/**
 * The vacation ledger functions (#1192): the balance is the sum of the
 * ledger, grants come on each anniversary and carry-over expires. Pure and
 * client-safe; the database access is in `vacation-ledger-repository.ts`.
 * Stubs: #1192 owns the bodies.
 */
import { stubDefault } from "@/lib/stubs";
import type { LedgerBalance, VacationLedgerEntry, VacationPolicy } from "@/lib/types/vacations-v2";

/** Vacation days per year for a number of full years of seniority under `policy` (extra days included). Stub: 0. */
export function daysForSeniority(years: number, policy: VacationPolicy): number {
  return stubDefault(0, years, policy);
}

/** Full years of seniority at `today` for someone who started on `startDate` (ISO dates). Stub: 0. */
export function seniorityYears(startDate: string, today: string): number {
  return stubDefault(0, startDate, today);
}

/** The balance of `entries` at `today`, with the carry-over about to expire. Stub: an all-zero balance. */
export function ledgerBalance(input: {
  entries: VacationLedgerEntry[];
  policy: VacationPolicy;
  startDate: string | null;
  today: string;
}): LedgerBalance {
  return stubDefault(
    { seniorityYears: 0, daysPerYear: 0, available: 0, taken: 0, pending: 0, expiring: null },
    input,
  );
}

/** The ledger rows the daily cron would add today: `otorgado` on an anniversary and `vence` for expired carry-over. Stub: none. */
export function dueLedgerEntries(input: {
  entries: VacationLedgerEntry[];
  policy: VacationPolicy;
  staff: { staffId: string; startDate: string | null };
  today: string;
}): Array<Pick<VacationLedgerEntry, "staffId" | "kind" | "days" | "effectiveOn" | "expiresOn" | "sourceKey">> {
  return stubDefault([], input);
}
