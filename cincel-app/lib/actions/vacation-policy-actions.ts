"use server";

import { toActionResult } from "@/lib/actions/action-result";
import { requireCapabilityUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { recordChange, recordComment } from "@/lib/repositories/history-repository";
import * as ledgerRepository from "@/lib/repositories/vacation-ledger-repository";
import * as policyRepository from "@/lib/repositories/vacation-policy-repository";
import { lockStaffVacations, existingStaffIds } from "@/lib/repositories/vacations-repository";
import type { ActionResult } from "@/lib/types/schedule";
import type { HolidaysSaved, VacationBalanceRow } from "@/lib/types/vacation-policy";
import type { AbsenceType, Holiday, VacationPolicy } from "@/lib/types/vacations-v2";
import { lftHolidays, parseHolidayImport } from "@/lib/vacations/holidays";
import {
  AbsenceTypeInputSchema,
  AdjustBalanceSchema,
  HolidayInputSchema,
  HolidayYearSchema,
  ImportHolidaysInputSchema,
  SaveVacationPolicyInputSchema,
  UpdateAbsenceTypeInputSchema,
} from "@/lib/vacations/policy-inputs";
import { loadBalanceRows } from "@/lib/vacations/policy-reads";
import { assertVacationDecider, vacationsToday } from "@/lib/vacations/reads";
import { UuidSchema, parseInput } from "@/lib/validation/redesign";

/**
 * Ajustes › Vacaciones (#1192): policy, absence types, holidays and "Ajustar
 * saldo". Every action re-checks `canDecideVacations`; the writes return
 * `ActionResult` and record the change in `history_events` (entity `staff`: the
 * person for a balance adjustment, the actor for company-wide settings).
 */

async function requireDecider() {
  const user = await requireCapabilityUser();
  assertVacationDecider(user);
  return user;
}

const yearOf = (date: string): number => Number(date.slice(0, 4));

/** The holidays of one year. Auth: `canDecideVacations`. */
export async function fetchHolidaysAction(input: { year: number }): Promise<Holiday[]> {
  await requireDecider();
  const { year } = parseInput(HolidayYearSchema, input);
  return ledgerRepository.listHolidays({ from: `${year}-01-01`, to: `${year}-12-31` });
}

/** Errors: `FORBIDDEN`, `INVALID`. */
export async function saveVacationPolicyAction(
  ...args: Parameters<typeof saveVacationPolicyActionImpl>
): Promise<ActionResult<VacationPolicy>> {
  return toActionResult(() => saveVacationPolicyActionImpl(...args));
}

async function saveVacationPolicyActionImpl(input: VacationPolicy): Promise<VacationPolicy> {
  const user = await requireDecider();
  const policy = parseInput(SaveVacationPolicyInputSchema, input);
  await db.transaction(async (tx) => {
    const before = await policyRepository.getVacationPolicy(tx);
    await policyRepository.saveVacationPolicy(policy, tx);
    if (JSON.stringify(before) !== JSON.stringify(policy)) {
      await recordChange(
        { entity: "staff", entityId: user.member.id, actorId: user.member.id, field: "vacation_policy", before: JSON.stringify(before), after: JSON.stringify(policy) },
        tx,
      );
    }
  });
  return policy;
}

function slugKey(name: string, taken: Set<string>): string {
  const base =
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "tipo";
  let key = base;
  for (let i = 2; taken.has(key); i += 1) key = `${base}_${i}`;
  return key;
}

/** A new absence type, last in the list. Errors: `FORBIDDEN`, `INVALID`. */
export async function createAbsenceTypeAction(
  ...args: Parameters<typeof createAbsenceTypeActionImpl>
): Promise<ActionResult<AbsenceType>> {
  return toActionResult(() => createAbsenceTypeActionImpl(...args));
}

async function createAbsenceTypeActionImpl(input: {
  name: string;
  paid: boolean;
  deductsVacation: boolean;
  requiresAttachment: boolean;
  allowsHalfDay: boolean;
  allowsHours: boolean;
  active: boolean;
}): Promise<AbsenceType> {
  const user = await requireDecider();
  const parsed = parseInput(AbsenceTypeInputSchema, input);
  return db.transaction(async (tx) => {
    const [keys, sortOrder] = await Promise.all([
      policyRepository.listAbsenceTypeKeys(tx),
      policyRepository.nextAbsenceTypeOrder(tx),
    ]);
    const key = slugKey(parsed.name, new Set(keys));
    const result = await ledgerRepository.createAbsenceType({ ...parsed, key, sortOrder }, tx);
    if (!result.ok) throw new Error("INVALID: key");
    const created = (await ledgerRepository.listAbsenceTypes({}, tx)).find((type) => type.key === key);
    if (!created) throw new Error("NOT_FOUND");
    await recordChange(
      { entity: "staff", entityId: user.member.id, actorId: user.member.id, field: "absence_type", before: null, after: created.name },
      tx,
    );
    return created;
  });
}

/** Edits the flags of a type (the key never changes). Errors: `FORBIDDEN`, `INVALID`, `NOT_FOUND`. */
export async function updateAbsenceTypeAction(
  ...args: Parameters<typeof updateAbsenceTypeActionImpl>
): Promise<ActionResult<AbsenceType>> {
  return toActionResult(() => updateAbsenceTypeActionImpl(...args));
}

async function updateAbsenceTypeActionImpl(input: {
  id: string;
  patch: Partial<{
    name: string;
    paid: boolean;
    deductsVacation: boolean;
    requiresAttachment: boolean;
    allowsHalfDay: boolean;
    allowsHours: boolean;
    active: boolean;
  }>;
}): Promise<AbsenceType> {
  const user = await requireDecider();
  const { id, patch } = parseInput(UpdateAbsenceTypeInputSchema, input);
  return db.transaction(async (tx) => {
    const before = await ledgerRepository.getAbsenceType(id, tx);
    if (!before) throw new Error("NOT_FOUND");
    if (Object.keys(patch).length === 0) return before;
    const result = await ledgerRepository.updateAbsenceType(id, patch, tx);
    if (!result.ok) throw new Error(result.error === "NOT_FOUND" ? "NOT_FOUND" : "INVALID: patch");
    const after = await ledgerRepository.getAbsenceType(id, tx);
    if (!after) throw new Error("NOT_FOUND");
    const changed = (Object.keys(patch) as Array<keyof typeof patch>).filter((field) => before[field] !== after[field]);
    for (const field of changed) {
      await recordChange(
        { entity: "staff", entityId: user.member.id, actorId: user.member.id, field: `absence_type.${before.key}.${field}`, before: before[field], after: after[field] },
        tx,
      );
    }
    return after;
  });
}

async function saveHolidays(
  user: { member: { id: string } },
  rows: Array<Omit<Holiday, "id">>,
  year: number,
): Promise<HolidaysSaved> {
  return db.transaction(async (tx) => {
    const kinds = [...new Set(rows.map((r) => r.kind))];
    const known = new Set<string>();
    for (const kind of kinds) {
      const dates = rows.filter((r) => r.kind === kind).map((r) => r.date);
      (await policyRepository.existingHolidayDates(kind, dates, tx)).forEach((d) => known.add(`${kind}:${d}`));
    }
    const saved = await ledgerRepository.upsertHolidays(rows, tx);
    if (!saved.ok) throw new Error("INVALID: holidays");
    const updated = rows.filter((r) => known.has(`${r.kind}:${r.date}`)).length;
    if (rows.length > 0) {
      await recordChange(
        {
          entity: "staff",
          entityId: user.member.id,
          actorId: user.member.id,
          field: "holidays",
          before: null,
          after: rows.map((r) => `${r.date} ${r.name}`).join("; ").slice(0, 2000),
        },
        tx,
      );
    }
    const holidays = await ledgerRepository.listHolidays({ from: `${year}-01-01`, to: `${year}-12-31` }, tx);
    return { holidays, added: rows.length - updated, updated };
  });
}

/** Adds the LFT holidays of a year (existing ones are kept in place). Errors: `FORBIDDEN`, `INVALID`. */
export async function seedLftHolidaysAction(
  ...args: Parameters<typeof seedLftHolidaysActionImpl>
): Promise<ActionResult<HolidaysSaved>> {
  return toActionResult(() => seedLftHolidaysActionImpl(...args));
}

async function seedLftHolidaysActionImpl(input: { year: number }): Promise<HolidaysSaved> {
  const user = await requireDecider();
  const { year } = parseInput(HolidayYearSchema, input);
  return saveHolidays(user, lftHolidays(year), year);
}

/** One company day, which can be a half day. Errors: `FORBIDDEN`, `INVALID`. */
export async function addHolidayAction(
  ...args: Parameters<typeof addHolidayActionImpl>
): Promise<ActionResult<HolidaysSaved>> {
  return toActionResult(() => addHolidayActionImpl(...args));
}

async function addHolidayActionImpl(input: { date: string; name: string; halfDay: boolean }): Promise<HolidaysSaved> {
  const user = await requireDecider();
  const parsed = parseInput(HolidayInputSchema, input);
  return saveHolidays(user, [{ ...parsed, kind: "empresa" }], yearOf(parsed.date));
}

/** Company days from CSV text (`fecha,nombre[,medio día]`); one bad line rejects all. Errors: `FORBIDDEN`, `INVALID`. */
export async function importHolidaysAction(
  ...args: Parameters<typeof importHolidaysActionImpl>
): Promise<ActionResult<HolidaysSaved>> {
  return toActionResult(() => importHolidaysActionImpl(...args));
}

async function importHolidaysActionImpl(input: { text: string; year: number }): Promise<HolidaysSaved> {
  const user = await requireDecider();
  const { text } = parseInput(ImportHolidaysInputSchema, { text: input.text });
  const { year } = parseInput(HolidayYearSchema, { year: input.year });
  const { rows, errors } = parseHolidayImport(text);
  if (errors.length > 0) throw new Error(`INVALID: ${errors[0]}`);
  if (rows.length === 0) throw new Error("INVALID: text");
  return saveHolidays(user, rows, year);
}

/** Errors: `FORBIDDEN`, `INVALID`, `NOT_FOUND`. */
export async function deleteHolidayAction(
  ...args: Parameters<typeof deleteHolidayActionImpl>
): Promise<ActionResult<string>> {
  return toActionResult(() => deleteHolidayActionImpl(...args));
}

async function deleteHolidayActionImpl(id: string): Promise<string> {
  const user = await requireDecider();
  const holidayId = parseInput(UuidSchema, id);
  await db.transaction(async (tx) => {
    const holiday = await policyRepository.getHoliday(holidayId, tx);
    if (!holiday) throw new Error("NOT_FOUND");
    const deleted = await ledgerRepository.deleteHoliday(holidayId, tx);
    if (!deleted.ok) throw new Error("NOT_FOUND");
    await recordChange(
      { entity: "staff", entityId: user.member.id, actorId: user.member.id, field: "holidays", before: `${holiday.date} ${holiday.name}`, after: null },
      tx,
    );
  });
  return holidayId;
}

/**
 * "Ajustar saldo": a signed `ajuste` row with a required reason, logged in the
 * person's history. Returns the person's new Saldos row.
 * Errors: `FORBIDDEN`, `INVALID`, `NOT_FOUND`.
 */
export async function adjustVacationBalanceAction(
  ...args: Parameters<typeof adjustVacationBalanceActionImpl>
): Promise<ActionResult<VacationBalanceRow>> {
  return toActionResult(() => adjustVacationBalanceActionImpl(...args));
}

async function adjustVacationBalanceActionImpl(input: { staffId: string; days: number; reason: string }): Promise<VacationBalanceRow> {
  const user = await requireDecider();
  const parsed = parseInput(AdjustBalanceSchema, input);
  const today = vacationsToday();
  const known = await existingStaffIds(db, [parsed.staffId]);
  if (!known.has(parsed.staffId)) throw new Error("NOT_FOUND");

  await db.transaction(async (tx) => {
    await lockStaffVacations(tx, parsed.staffId);
    const before = await ledgerRepository.sumLedgerDays(parsed.staffId, today, tx);
    const appended = await ledgerRepository.appendLedgerEntries(
      [
        {
          staffId: parsed.staffId,
          kind: "ajuste",
          days: parsed.days,
          effectiveOn: today,
          expiresOn: null,
          requestId: null,
          reason: parsed.reason,
          createdBy: user.member.id,
          sourceKey: null,
        },
      ],
      tx,
    );
    if (!appended.ok) throw new Error("INVALID: days");
    const after = await ledgerRepository.sumLedgerDays(parsed.staffId, today, tx);
    await recordChange(
      { entity: "staff", entityId: parsed.staffId, actorId: user.member.id, field: "vacation_balance", before, after },
      tx,
    );
    await recordComment(
      {
        entity: "staff",
        entityId: parsed.staffId,
        actorId: user.member.id,
        comment: `Ajuste de saldo de vacaciones: ${parsed.days > 0 ? "+" : ""}${parsed.days} días. Motivo: ${parsed.reason}`,
      },
      tx,
    );
  });

  const [row] = await loadBalanceRows([parsed.staffId]);
  if (!row) throw new Error("NOT_FOUND");
  return row;
}
