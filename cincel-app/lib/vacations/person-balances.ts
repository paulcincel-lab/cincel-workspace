import "server-only";

import { localIsoDate } from "@/lib/dashboard/task-trend";
import { db } from "@/lib/db/client";
import * as ledgerRepository from "@/lib/repositories/vacation-ledger-repository";
import type { NewLedgerRow } from "@/lib/repositories/vacation-ledger-repository";
import type { OwnerDb } from "@/lib/repositories/owner-scoped";
import * as vacationsRepository from "@/lib/repositories/vacations-repository";
import { getTimeTrackingSettings, TIME_TRACKING_TIME_ZONE } from "@/lib/time-tracking/settings";
import type { LedgerBalance, VacationLedgerEntry, VacationPolicy } from "@/lib/types/vacations-v2";
import { entitledDays, vacationBalance } from "@/lib/vacations/balance";
import { ledgerBalance, legacyAsLedgerBalance, openingEntries, usesLedgerBalance } from "@/lib/vacations/ledger";

/**
 * One place that decides which balance a person sees (#1192). With a hire date
 * and its opening ledger entry it is the ledger balance; without, it is the
 * old `vacationBalance` result, exactly. Every screen that shows a balance
 * (Mi tiempo libre, Mis vacaciones, Saldos, the approval queue) goes through
 * `loadPersonBalances`, so they cannot disagree.
 */

export type BalanceSubject = { staffId: string; startDate: string | null; overrideDays: number | null };

/** Days of open requests that come off the vacation balance of the ledger. */
export function pendingDeductingDays(
  rows: Array<{ status: string; days: number; kind: string; absenceTypeId: string | null }>,
  deductsByType: Map<string, boolean>,
): number {
  return rows
    .filter((r) => r.status === "pendiente" || r.status === "en_segunda_revision")
    .filter((r) => (r.absenceTypeId ? deductsByType.get(r.absenceTypeId) : r.kind === "vacaciones"))
    .reduce((sum, r) => sum + r.days, 0);
}

/** The old balance of the year of `today` for each person, as the ledger shape. */
async function legacyBalances(
  people: BalanceSubject[],
  today: string,
  executor: OwnerDb,
): Promise<Map<string, ReturnType<typeof vacationBalance>>> {
  const out = new Map<string, ReturnType<typeof vacationBalance>>();
  if (people.length === 0) return out;
  const year = today.slice(0, 4);
  const [rows, settings, daysPerYear] = await Promise.all([
    vacationsRepository.listVacationRequests(executor, {
      from: `${year}-01-01`,
      to: `${year}-12-31`,
      staffIds: people.map((p) => p.staffId),
    }),
    getTimeTrackingSettings(),
    vacationsRepository.getOrgDaysPerYear(executor),
  ]);
  for (const person of people) {
    out.set(
      person.staffId,
      vacationBalance({
        entitled: entitledDays(person.overrideDays, daysPerYear),
        requests: rows.filter((r) => r.staffId === person.staffId).map((r) => ({ from: r.fromDate, to: r.toDate, status: r.status, days: r.days })),
        today,
        workDays: settings.workDays,
      }),
    );
  }
  return out;
}

/**
 * The balance of each person. `entries` are their ledger rows; `pendingDays`
 * (per person) are open requests that deduct, used by the ledger balance only
 * (the old balance already counts its own pending requests).
 */
export async function loadPersonBalances(input: {
  people: BalanceSubject[];
  entries: VacationLedgerEntry[];
  policy: VacationPolicy;
  today: string;
  pendingDays?: Map<string, number>;
  executor?: OwnerDb;
}): Promise<Map<string, { balance: LedgerBalance; legacy: boolean }>> {
  const { people, entries, policy, today } = input;
  const executor = input.executor ?? db;
  const entriesOf = (id: string) => entries.filter((e) => e.staffId === id);
  const legacyPeople = people.filter((p) => !usesLedgerBalance({ hireDate: p.startDate, entries: entriesOf(p.staffId), staffId: p.staffId }));
  const legacy = await legacyBalances(legacyPeople, today, executor);
  const out = new Map<string, { balance: LedgerBalance; legacy: boolean }>();
  for (const person of people) {
    const old = legacy.get(person.staffId);
    out.set(
      person.staffId,
      old
        ? { balance: legacyAsLedgerBalance({ balance: old }), legacy: true }
        : {
            balance: ledgerBalance({
              entries: entriesOf(person.staffId),
              policy,
              startDate: person.startDate,
              today,
              pendingDays: input.pendingDays?.get(person.staffId),
            }),
            legacy: false,
          },
    );
  }
  return out;
}

export type SetHireDateResult = { ok: true; wrote: boolean } | { ok: false; error: string };

/**
 * Call when a person's hire date is saved (the member editor, #1192b). The
 * first time, it writes one `ajuste` entry "Saldo inicial" (stable
 * `source_key`) that makes the ledger balance equal the old balance the
 * person saw, so nothing changes for them; later calls add nothing. The
 * `staff.hire_date` column itself is saved by the editor's own update.
 */
export async function setHireDate(
  staffId: string,
  date: string,
  today: string = localIsoDate(new Date(), TIME_TRACKING_TIME_ZONE),
  executor: OwnerDb = db,
): Promise<SetHireDateResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "INVALID_DATE" };
  try {
    const entries = await ledgerRepository.listLedgerEntries(staffId, executor);
    const me = await vacationsRepository.getStaffForVacations(executor, staffId);
    if (!me) return { ok: false, error: "NOT_FOUND" };
    const old = (await legacyBalances([{ staffId, startDate: null, overrideDays: me.vacationDays }], today, executor)).get(staffId);
    if (!old) return { ok: false, error: "NOT_FOUND" };
    // The balance without the days of waiting requests; the ledger balance subtracts those itself.
    const rows = openingEntries({ staffId, entries, oldAvailable: old.available + old.pending, today });
    if (rows.length === 0) return { ok: true, wrote: false };
    const result = await ledgerRepository.appendLedgerEntries(
      rows.map((r): NewLedgerRow => ({ ...r, requestId: null, createdBy: null })),
      executor,
    );
    return result.ok ? { ok: true, wrote: true } : { ok: false, error: result.error };
  } catch (err) {
    return { ok: false, error: err instanceof Error && err.message ? err.message : "UNKNOWN" };
  }
}
