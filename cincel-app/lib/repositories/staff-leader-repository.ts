/**
 * Typed stubs for the direct-lead relation (`staff.leader_id`, #1192). Reads
 * return safe empty defaults and writes throw until the owning issue fills
 * them in. Nothing calls these yet, so no behaviour changes.
 */
import type { DirectReport, SetStaffLeaderInput, StaffLeader } from "@/lib/types/vacation-leader";

/** The direct lead of a person, or null when none is set. */
export async function getStaffLeader(_staffId: string): Promise<StaffLeader | null> {
  return null;
}

/** People whose direct lead is `leaderId`. */
export async function listDirectReports(_leaderId: string): Promise<DirectReport[]> {
  return [];
}

export async function setStaffLeader(_input: SetStaffLeaderInput): Promise<void> {
  throw new Error("not implemented: setStaffLeader");
}
