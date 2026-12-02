import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { db } from "@/lib/db/client";
import { listLeaderIds } from "@/lib/repositories/staff-leader-repository";
import * as vacationsRepository from "@/lib/repositories/vacations-repository";
import { canDecideUnderApprover, type ApproverRoute, type VacationApprover } from "@/lib/vacations/approvers";

/** Routing facts (leader, whether the leader can decide) for the requesters of a batch of requests. */
export async function loadRoutes(requesterIds: string[]): Promise<(requesterId: string, stage?: ApproverRoute["stage"]) => ApproverRoute> {
  const [leaders, deciders] = await Promise.all([listLeaderIds(requesterIds, db), vacationsRepository.listDeciders(db)]);
  const deciderIds = new Set(deciders.map((d) => d.id));
  return (requesterId, stage) => {
    const requesterLeaderId = leaders.get(requesterId) ?? null;
    return { requesterLeaderId, leaderCanDecide: requesterLeaderId !== null && deciderIds.has(requesterLeaderId), stage };
  };
}

/** Whether `user` may decide the request of `requesterId` under the policy approver. */
export async function canUserDecideRequest(
  approver: VacationApprover,
  user: Pick<AuthenticatedUser, "access" | "member">,
  requesterId: string,
  stage: ApproverRoute["stage"],
): Promise<boolean> {
  if (approver !== "lider_directo") return canDecideUnderApprover(approver, user.access);
  const route = (await loadRoutes([requesterId]))(requesterId, stage);
  return canDecideUnderApprover(approver, user.access, { actorId: user.member.id, route });
}
