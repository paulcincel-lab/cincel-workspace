/**
 * The direct-lead relation (`staff.leader_id`, #1192): reads and the single
 * write, which records a history event.
 */
import { and, eq, inArray, isNull } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { staff } from "@/lib/db/schema";
import type { FlowExecutor } from "@/lib/project-flow/db";
import { recordChange } from "@/lib/repositories/history-repository";
import type { DirectReport, SetStaffLeaderInput, StaffLeader } from "@/lib/types/vacation-leader";

const fullName = (r: { name: string; lastName: string | null }): string => [r.name, r.lastName].filter(Boolean).join(" ");

/** The direct lead of a person, or null when none is set. */
export async function getStaffLeader(staffId: string, executor: FlowExecutor = db): Promise<StaffLeader | null> {
  const [row] = await executor
    .select({ id: staff.id, leaderId: staff.leaderId })
    .from(staff)
    .where(and(eq(staff.id, staffId), isNull(staff.deletedAt)))
    .limit(1);
  if (!row) return null;
  let leaderName: string | null = null;
  if (row.leaderId) {
    const [leader] = await executor
      .select({ name: staff.name, lastName: staff.lastName })
      .from(staff)
      .where(eq(staff.id, row.leaderId))
      .limit(1);
    leaderName = leader ? fullName(leader) : null;
  }
  return { staffId: row.id, leaderId: row.leaderId, leaderName };
}

/** Leader id per person (only people that have one), for routing a batch of requests. */
export async function listLeaderIds(staffIds: string[], executor: FlowExecutor = db): Promise<Map<string, string>> {
  if (staffIds.length === 0) return new Map();
  const rows = await executor
    .select({ id: staff.id, leaderId: staff.leaderId })
    .from(staff)
    .where(inArray(staff.id, [...new Set(staffIds)]));
  const map = new Map<string, string>();
  for (const r of rows) if (r.leaderId) map.set(r.id, r.leaderId);
  return map;
}

/** People whose direct lead is `leaderId`. */
export async function listDirectReports(leaderId: string, executor: FlowExecutor = db): Promise<DirectReport[]> {
  const rows = await executor
    .select({ id: staff.id, name: staff.name, lastName: staff.lastName })
    .from(staff)
    .where(and(eq(staff.leaderId, leaderId), eq(staff.active, true), isNull(staff.deletedAt)));
  return rows.map((r) => ({ staffId: r.id, name: fullName(r) }));
}

/**
 * Sets or clears the direct lead and records a `leader_id` history event.
 * The leader must be an active person and not the person themself.
 */
export async function setStaffLeader(input: SetStaffLeaderInput, actorId: string, executor: FlowExecutor = db): Promise<boolean> {
  if (input.leaderId === input.staffId) throw new Error("INVALID: leader");
  const [before] = await executor
    .select({ leaderId: staff.leaderId })
    .from(staff)
    .where(and(eq(staff.id, input.staffId), isNull(staff.deletedAt)))
    .limit(1);
  if (!before) throw new Error("NOT_FOUND: staff");
  if (input.leaderId) {
    const [leader] = await executor
      .select({ id: staff.id })
      .from(staff)
      .where(and(eq(staff.id, input.leaderId), eq(staff.active, true), isNull(staff.deletedAt)))
      .limit(1);
    if (!leader) throw new Error("NOT_FOUND: leader");
  }
  if ((before.leaderId ?? null) === input.leaderId) return false;
  await executor.update(staff).set({ leaderId: input.leaderId }).where(eq(staff.id, input.staffId));
  await recordChange(
    { entity: "staff", entityId: input.staffId, actorId, field: "leaderId", before: before.leaderId, after: input.leaderId },
    executor,
  );
  return true;
}
