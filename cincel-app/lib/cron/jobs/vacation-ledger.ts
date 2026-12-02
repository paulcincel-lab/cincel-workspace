/**
 * Cron job `vacation-ledger` (#1192). Once per local day (window
 * `vacation-ledger:<YYYY-MM-DD>`): grants the days of each work anniversary
 * (or of 1 January with the calendar-year period), carries over what the
 * policy allows and expires the carry-over that ran out. Only people with a
 * hire date and their opening entry (`setHireDate`) are included; the rest
 * keep the old balance. Rows carry a
 * `source_key`, so a repeated run adds nothing.
 */
import { registerJob, type CronJob } from "@/lib/cron/registry";
import { localIsoDate } from "@/lib/dashboard/task-trend";
import type { OwnerDb } from "@/lib/repositories/owner-scoped";
import { getVacationPolicy } from "@/lib/repositories/vacation-policy-repository";
import { appendLedgerEntries, listLedgerEntriesFor, listStaffForLedger } from "@/lib/repositories/vacation-ledger-repository";
import { TIME_TRACKING_TIME_ZONE } from "@/lib/time-tracking/local-time";
import type { VacationLedgerEntry } from "@/lib/types/vacations-v2";
import { dueLedgerEntries, usesLedgerBalance } from "@/lib/vacations/ledger";

/** Adds the ledger rows due on `today` for every active person; returns how many it added. */
export async function runVacationLedger(db: OwnerDb, today: string): Promise<number> {
  const [policy, people] = await Promise.all([getVacationPolicy(db), listStaffForLedger(db)]);
  const entries = await listLedgerEntriesFor(
    people.map((p) => p.staffId),
    db,
  );
  const byStaff = new Map<string, VacationLedgerEntry[]>();
  for (const entry of entries) {
    const list = byStaff.get(entry.staffId) ?? [];
    list.push(entry);
    byStaff.set(entry.staffId, list);
  }

  const rows: Parameters<typeof appendLedgerEntries>[0] = [];
  for (const person of people) {
    // No hire date: not listed. A hire date without its opening entry yet: wait for it,
    // so the first run cannot grant days on top of the balance the person already saw.
    if (!person.startDate || !usesLedgerBalance({ hireDate: person.startDate, entries: byStaff.get(person.staffId) ?? [], staffId: person.staffId })) continue;
    const due = dueLedgerEntries({ entries: byStaff.get(person.staffId) ?? [], policy, staff: person, today });
    for (const row of due) rows.push({ ...row, requestId: null, reason: null, createdBy: null });
  }
  if (rows.length === 0) return 0;
  const result = await appendLedgerEntries(rows, db);
  if (!result.ok) throw new Error(`vacation-ledger: ${result.error}`);
  return rows.length;
}

export const vacationLedgerJob: CronJob = {
  name: "vacation-ledger",
  due: (now, tz) => ({ run: true, windowKey: `vacation-ledger:${localIsoDate(now, tz)}` }),
  run: async ({ db, now }) => ({ count: await runVacationLedger(db, localIsoDate(now, TIME_TRACKING_TIME_ZONE)) }),
};

registerJob(vacationLedgerJob);
