/**
 * Who decides a time-off request under `approval.approver` (#1192). Plain
 * module, client-safe.
 *
 * - `permiso`: whoever holds the approve permission (`canDecideVacations`:
 *   Administrador and Dirección).
 * - `direccion`: only the Dirección role.
 * - `lider_directo`: the requester's leader (`staff.leader_id`) decides the
 *   first level. A person without a leader, or whose leader cannot decide
 *   vacations (no Administrador/Dirección access), falls back to Dirección.
 *   The second level of a long request always goes to Dirección, so a
 *   different person reviews it.
 */
import type { SystemAccessRole } from "@/lib/data/roles";
import type { VacationPolicy } from "@/lib/types/vacations-v2";

export type VacationApprover = VacationPolicy["approval"]["approver"];

/** Per-request routing facts for `lider_directo`. */
export type ApproverRoute = {
  /** `staff.leader_id` of the requester. */
  requesterLeaderId: string | null | undefined;
  /** Whether that leader holds the approve permission (is in the decider pool). */
  leaderCanDecide: boolean;
  /** `en_segunda_revision` requests go to Dirección under `lider_directo`. */
  stage?: "first" | "second";
};

/** The leader decides this request (a leader is set and can decide), not the Dirección fallback. */
function leaderRoutes(route: ApproverRoute): boolean {
  return route.stage !== "second" && !!route.requesterLeaderId && route.leaderCanDecide;
}

/**
 * Whether a person with `access` may decide requests under `approver`. Without
 * `actor` and `route` this is the coarse gate (queue level); with them,
 * `lider_directo` narrows to the request's leader or the Dirección fallback.
 */
export function canDecideUnderApprover(
  approver: VacationApprover,
  access: SystemAccessRole | null | undefined,
  scope?: { actorId: string; route: ApproverRoute },
): boolean {
  if (approver === "direccion") return access === "Dirección";
  const generic = access === "Administrador" || access === "Dirección";
  if (approver !== "lider_directo" || !scope) return generic;
  if (leaderRoutes(scope.route)) return generic && scope.actorId === scope.route.requesterLeaderId;
  return access === "Dirección";
}

/** The deciders (with their access role) that the policy routes requests to. */
export function filterDeciders<T extends { id?: string; access: SystemAccessRole }>(
  approver: VacationApprover,
  deciders: readonly T[],
  route?: Omit<ApproverRoute, "leaderCanDecide">,
): T[] {
  if (approver !== "lider_directo" || !route) return deciders.filter((d) => canDecideUnderApprover(approver, d.access));
  const leader = route.stage !== "second" && route.requesterLeaderId ? deciders.find((d) => d.id === route.requesterLeaderId) : undefined;
  if (leader) return [leader];
  return deciders.filter((d) => d.access === "Dirección");
}
