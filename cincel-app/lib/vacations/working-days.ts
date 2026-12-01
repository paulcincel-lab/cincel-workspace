/**
 * Working-day counting of a request (#1192): leaves out the days that are not
 * `workDays` and the holidays; a half day is 0.5 and hours convert with
 * `hoursPerDay`. Pure and client-safe. The existing `workDaysInRange` in
 * `balance.ts` keeps serving today's flow.
 */
import { stubDefault } from "@/lib/stubs";
import type { VacationDaysInput } from "@/lib/types/vacations-v2";

/**
 * Days a request takes (0.5 for a half day, hours over `hoursPerDay`).
 * Stub (#1192 owns the body): 0.
 */
export function countVacationDays(input: VacationDaysInput): number {
  return stubDefault(0, input);
}
