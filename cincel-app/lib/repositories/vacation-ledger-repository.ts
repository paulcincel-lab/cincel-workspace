/**
 * Repository of the Vacaciones tables added by #1192: `absence_types`,
 * `holidays` and `vacation_ledger`. Authorization is checked by the actions.
 * Existing request reads and writes stay in `vacations-repository.ts`.
 */
import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { absenceTypes, holidays, staff, vacationLedger } from "@/lib/db/schema";
import type { OwnerDb } from "@/lib/repositories/owner-scoped";
import type { AbsenceType, Holiday, VacationLedgerEntry, VacationLedgerKind } from "@/lib/types/vacations-v2";

/** Result of a write: `ok`, or a short error code. */
export type LedgerWriteResult = { ok: true } | { ok: false; error: string };

export type NewLedgerRow = Pick<
  VacationLedgerEntry,
  "staffId" | "kind" | "days" | "effectiveOn" | "expiresOn" | "requestId" | "reason" | "createdBy" | "sourceKey"
>;

function errorCode(err: unknown): string {
  return err instanceof Error && err.message ? err.message : "UNKNOWN";
}

// ── Absence types ───────────────────────────────────────────────────────────

function toAbsenceType(row: typeof absenceTypes.$inferSelect): AbsenceType {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    paid: row.paid,
    deductsVacation: row.deductsVacation,
    requiresAttachment: row.requiresAttachment,
    allowsHalfDay: row.allowsHalfDay,
    allowsHours: row.allowsHours,
    active: row.active,
    sortOrder: row.sortOrder,
    legacyKind: row.legacyKind,
  };
}

/** Every type, active or not, in `sortOrder`. */
export async function listAbsenceTypes(options: { activeOnly?: boolean } = {}, executor: OwnerDb = db): Promise<AbsenceType[]> {
  const rows = await executor
    .select()
    .from(absenceTypes)
    .where(options.activeOnly ? eq(absenceTypes.active, true) : undefined)
    .orderBy(asc(absenceTypes.sortOrder), asc(absenceTypes.name), asc(absenceTypes.id));
  return rows.map(toAbsenceType);
}

export async function getAbsenceType(id: string, executor: OwnerDb = db): Promise<AbsenceType | null> {
  const [row] = await executor.select().from(absenceTypes).where(eq(absenceTypes.id, id)).limit(1);
  return row ? toAbsenceType(row) : null;
}

export async function createAbsenceType(input: Omit<AbsenceType, "id" | "legacyKind">, executor: OwnerDb = db): Promise<LedgerWriteResult> {
  try {
    await executor.insert(absenceTypes).values({
      key: input.key,
      name: input.name,
      paid: input.paid,
      deductsVacation: input.deductsVacation,
      requiresAttachment: input.requiresAttachment,
      allowsHalfDay: input.allowsHalfDay,
      allowsHours: input.allowsHours,
      active: input.active,
      sortOrder: input.sortOrder,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorCode(err) };
  }
}

export async function updateAbsenceType(
  id: string,
  patch: Partial<Omit<AbsenceType, "id" | "key" | "legacyKind">>,
  executor: OwnerDb = db,
): Promise<LedgerWriteResult> {
  try {
    const rows = await executor
      .update(absenceTypes)
      .set({ ...patch })
      .where(eq(absenceTypes.id, id))
      .returning({ id: absenceTypes.id });
    return rows.length > 0 ? { ok: true } : { ok: false, error: "NOT_FOUND" };
  } catch (err) {
    return { ok: false, error: errorCode(err) };
  }
}

// ── Holidays ────────────────────────────────────────────────────────────────

function toHoliday(row: typeof holidays.$inferSelect): Holiday {
  return { id: row.id, date: row.date, name: row.name, kind: row.kind, halfDay: row.halfDay };
}

/** Holidays whose date falls in `[from, to]`, oldest first. */
export async function listHolidays(range: { from: string; to: string }, executor: OwnerDb = db): Promise<Holiday[]> {
  if (range.to < range.from) return [];
  const rows = await executor
    .select()
    .from(holidays)
    .where(and(gte(holidays.date, range.from), lte(holidays.date, range.to)))
    .orderBy(asc(holidays.date), asc(holidays.kind), asc(holidays.id));
  return rows.map(toHoliday);
}

/** Inserts holidays, or updates the name and half day of the one already on that date and kind. */
export async function upsertHolidays(rows: Array<Omit<Holiday, "id">>, executor: OwnerDb = db): Promise<LedgerWriteResult> {
  if (rows.length === 0) return { ok: true };
  try {
    await executor
      .insert(holidays)
      .values(rows.map((r) => ({ date: r.date, name: r.name, kind: r.kind, halfDay: r.halfDay })))
      .onConflictDoUpdate({
        target: [holidays.date, holidays.kind],
        set: { name: sql`excluded.name`, halfDay: sql`excluded.half_day`, updatedAt: new Date() },
      });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorCode(err) };
  }
}

export async function deleteHoliday(id: string, executor: OwnerDb = db): Promise<LedgerWriteResult> {
  try {
    const rows = await executor.delete(holidays).where(eq(holidays.id, id)).returning({ id: holidays.id });
    return rows.length > 0 ? { ok: true } : { ok: false, error: "NOT_FOUND" };
  } catch (err) {
    return { ok: false, error: errorCode(err) };
  }
}

// ── Ledger ──────────────────────────────────────────────────────────────────

function toLedgerEntry(row: typeof vacationLedger.$inferSelect): VacationLedgerEntry {
  return {
    id: row.id,
    staffId: row.staffId,
    kind: row.kind,
    days: row.days,
    effectiveOn: row.effectiveOn,
    expiresOn: row.expiresOn,
    requestId: row.requestId,
    reason: row.reason,
    createdBy: row.createdBy,
    sourceKey: row.sourceKey,
    createdAt: row.createdAt.toISOString(),
  };
}

/** The ledger rows of a person, oldest first. */
export async function listLedgerEntries(staffId: string, executor: OwnerDb = db): Promise<VacationLedgerEntry[]> {
  const rows = await executor
    .select()
    .from(vacationLedger)
    .where(eq(vacationLedger.staffId, staffId))
    .orderBy(asc(vacationLedger.effectiveOn), asc(vacationLedger.createdAt), asc(vacationLedger.id));
  return rows.map(toLedgerEntry);
}

/** The ledger rows of several people, oldest first (for the team views and the daily job). */
export async function listLedgerEntriesFor(staffIds: string[], executor: OwnerDb = db): Promise<VacationLedgerEntry[]> {
  const ids = [...new Set(staffIds)];
  if (ids.length === 0) return [];
  const rows = await executor
    .select()
    .from(vacationLedger)
    .where(inArray(vacationLedger.staffId, ids))
    .orderBy(asc(vacationLedger.effectiveOn), asc(vacationLedger.createdAt), asc(vacationLedger.id));
  return rows.map(toLedgerEntry);
}

/**
 * The sum of a person's ledger at `asOf`: rows effective by then, plus the
 * `tomado` rows still ahead (days of approved requests are already spoken for).
 * Carry-over that expired is taken off by its own `vence` row.
 */
export async function sumLedgerDays(staffId: string, asOf: string, executor: OwnerDb = db): Promise<number> {
  const [row] = await executor
    .select({ total: sql<string>`coalesce(sum(${vacationLedger.days}), 0)` })
    .from(vacationLedger)
    .where(
      and(
        eq(vacationLedger.staffId, staffId),
        sql`(${vacationLedger.effectiveOn} <= ${asOf}::date or ${vacationLedger.kind} = 'tomado')`,
      ),
    );
  return Math.round(Number(row?.total ?? 0) * 100) / 100;
}

/** Appends rows; `source_key` makes the daily cron idempotent (a repeated key is skipped). */
export async function appendLedgerEntries(rows: NewLedgerRow[], executor: OwnerDb = db): Promise<LedgerWriteResult> {
  if (rows.length === 0) return { ok: true };
  try {
    await executor
      .insert(vacationLedger)
      .values(
        rows.map((r) => ({
          staffId: r.staffId,
          kind: r.kind,
          days: r.days,
          effectiveOn: r.effectiveOn,
          expiresOn: r.expiresOn,
          requestId: r.requestId,
          reason: r.reason,
          createdBy: r.createdBy,
          sourceKey: r.sourceKey,
        })),
      )
      .onConflictDoNothing();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorCode(err) };
  }
}

/** Removes the rows a request left in the ledger (cancelled or re-decided), of one kind. */
export async function deleteLedgerEntriesForRequest(
  requestId: string,
  kind: VacationLedgerKind = "tomado",
  executor: OwnerDb = db,
): Promise<LedgerWriteResult> {
  try {
    await executor.delete(vacationLedger).where(and(eq(vacationLedger.requestId, requestId), eq(vacationLedger.kind, kind)));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorCode(err) };
  }
}

/**
 * Active people for the daily job with the day their seniority counts from.
 * There is no hire-date column yet: it is the day the person was created.
 */
export async function listStaffForLedger(executor: OwnerDb = db): Promise<{ staffId: string; startDate: string | null }[]> {
  const rows = await executor
    .select({
      id: staff.id,
      startDate: sql<string>`to_char(${staff.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`,
    })
    .from(staff)
    .where(and(eq(staff.active, true), isNull(staff.deletedAt)))
    .orderBy(asc(staff.createdAt), asc(staff.id));
  return rows.map((r) => ({ staffId: r.id, startDate: r.startDate }));
}
