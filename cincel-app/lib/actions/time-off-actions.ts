"use server";

import { requireCapabilityUser } from "@/lib/auth/session";
import type { MyTimeOff } from "@/lib/vacations/time-off";
import { readMyTimeOff } from "@/lib/vacations/time-off-reads";

/**
 * The caller's "Mi tiempo libre" (#1192): ledger balance, hours of paid
 * permits, active absence types, the year's holidays, the approval rules and
 * the requests of the year. Auth: owner (always the session's own id).
 * Requesting and cancelling stay in `vacations-actions.ts`.
 */
export async function fetchMyTimeOffAction(): Promise<MyTimeOff> {
  const user = await requireCapabilityUser();
  return readMyTimeOff(user.member.id);
}
