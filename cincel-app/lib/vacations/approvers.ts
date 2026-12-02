/**
 * Who decides a time-off request under `approval.approver` (#1192). Plain
 * module, client-safe.
 *
 * - `permiso`: whoever holds the approve permission (`canDecideVacations`:
 *   Administrador and Dirección).
 * - `direccion`: only the Dirección role.
 * - `lider_directo`: the app has no leader/manager relation between people
 *   (`staff` has no such column), so it routes like `permiso` until one exists.
 */
import type { SystemAccessRole } from "@/lib/data/roles";
import type { VacationPolicy } from "@/lib/types/vacations-v2";

export type VacationApprover = VacationPolicy["approval"]["approver"];

/** Whether a person with `access` may decide requests under `approver`. */
export function canDecideUnderApprover(approver: VacationApprover, access: SystemAccessRole | null | undefined): boolean {
  if (approver === "direccion") return access === "Dirección";
  return access === "Administrador" || access === "Dirección";
}

/** The deciders (with their access role) that the policy routes requests to. */
export function filterDeciders<T extends { access: SystemAccessRole }>(approver: VacationApprover, deciders: readonly T[]): T[] {
  return deciders.filter((d) => canDecideUnderApprover(approver, d.access));
}
