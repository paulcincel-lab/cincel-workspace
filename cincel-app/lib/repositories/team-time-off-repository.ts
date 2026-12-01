/**
 * Reads of Tiempo libre del equipo (#1192): the people with their puesto and
 * área, the requests of a month and the queue of the approvers, and the
 * project deliveries a request may collide with. Authorization is checked by
 * the callers.
 */
import { and, asc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";

import { db } from "@/lib/db/client";
import {
  positionPhases,
  positions,
  projects,
  staff,
  staffPositions,
  vacationRequests,
  workflowPhases,
  workflows,
} from "@/lib/db/schema";
import type { OwnerDb } from "@/lib/repositories/owner-scoped";
import { staffFullName, type VacationRequestRow } from "@/lib/repositories/vacations-repository";
import type { TeamPerson } from "@/lib/vacations/team-time-off";

/** Active staff with their puesto and the áreas (etapas) their puestos work in, by name. */
export async function listTeamPeople(executor: OwnerDb = db): Promise<TeamPerson[]> {
  const [people, puestoRows, areaRows] = await Promise.all([
    executor
      .select({ id: staff.id, name: staff.name, lastName: staff.lastName })
      .from(staff)
      .where(and(eq(staff.active, true), isNull(staff.deletedAt)))
      .orderBy(asc(staff.name), asc(staff.lastName)),
    executor
      .select({ staffId: staffPositions.staffId, name: positions.name })
      .from(staffPositions)
      .innerJoin(positions, eq(positions.id, staffPositions.positionId))
      .where(isNull(positions.deletedAt))
      .orderBy(asc(positions.sortOrder), asc(positions.name)),
    executor
      .selectDistinct({ staffId: staffPositions.staffId, name: workflows.name, sortOrder: workflows.sortOrder })
      .from(staffPositions)
      .innerJoin(positions, eq(positions.id, staffPositions.positionId))
      .innerJoin(positionPhases, eq(positionPhases.positionId, positions.id))
      .innerJoin(workflowPhases, eq(workflowPhases.id, positionPhases.phaseId))
      .innerJoin(workflows, eq(workflows.id, workflowPhases.workflowId))
      .where(and(isNull(positions.deletedAt), isNull(workflows.deletedAt), eq(workflows.active, true)))
      .orderBy(asc(workflows.sortOrder), asc(workflows.name)),
  ]);

  const puestoOf = new Map<string, string>();
  for (const row of puestoRows) if (!puestoOf.has(row.staffId)) puestoOf.set(row.staffId, row.name);
  const areasOf = new Map<string, string[]>();
  for (const row of areaRows) areasOf.set(row.staffId, [...(areasOf.get(row.staffId) ?? []), row.name]);

  return people.map((p) => ({
    staffId: p.id,
    name: staffFullName(p),
    puesto: puestoOf.get(p.id) ?? null,
    areas: areasOf.get(p.id) ?? [],
  }));
}

export type TimeOffRequestRow = VacationRequestRow;

/** Requests overlapping `[from, to]` in the given statuses, oldest first. */
export async function listRequestsInRange(
  range: { from: string; to: string },
  statuses: TimeOffRequestRow["status"][],
  executor: OwnerDb = db,
): Promise<TimeOffRequestRow[]> {
  if (statuses.length === 0) return [];
  return executor
    .select()
    .from(vacationRequests)
    .where(
      and(
        lte(vacationRequests.fromDate, range.to),
        gte(vacationRequests.toDate, range.from),
        inArray(vacationRequests.status, statuses),
      ),
    )
    .orderBy(asc(vacationRequests.fromDate), asc(vacationRequests.createdAt));
}

/** Every request waiting for a decision (first or second level), oldest first. */
export async function listQueueRequests(executor: OwnerDb = db): Promise<TimeOffRequestRow[]> {
  return executor
    .select()
    .from(vacationRequests)
    .where(inArray(vacationRequests.status, ["pendiente", "en_segunda_revision"]))
    .orderBy(asc(vacationRequests.createdAt), asc(vacationRequests.fromDate));
}

/** Names of the given staff (for "decidió primero …"), by id. */
export async function staffNamesById(ids: string[], executor: OwnerDb = db): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await executor
    .select({ id: staff.id, name: staff.name, lastName: staff.lastName })
    .from(staff)
    .where(inArray(staff.id, ids));
  return new Map(rows.map((r) => [r.id, staffFullName(r)]));
}

/** Live projects in progress that end (are delivered) inside `[from, to]` and that `staffIds` manage or coordinate. */
export async function listDeliveriesFor(
  range: { from: string; to: string },
  staffIds: string[],
  executor: OwnerDb = db,
): Promise<Array<{ staffId: string; projectName: string; date: string }>> {
  if (staffIds.length === 0) return [];
  const rows = await executor
    .select({
      name: projects.name,
      date: projects.endDate,
      managerId: projects.managerId,
      coordinatorId: projects.coordinatorId,
    })
    .from(projects)
    .where(
      and(
        isNull(projects.deletedAt),
        eq(projects.status, "activo"),
        gte(projects.endDate, range.from),
        lte(projects.endDate, range.to),
        or(inArray(projects.managerId, staffIds), inArray(projects.coordinatorId, staffIds)),
      ),
    )
    .orderBy(asc(projects.endDate), asc(projects.name));
  const wanted = new Set(staffIds);
  const out: Array<{ staffId: string; projectName: string; date: string }> = [];
  for (const row of rows) {
    if (!row.date) continue;
    for (const id of new Set([row.managerId, row.coordinatorId])) {
      if (id && wanted.has(id)) out.push({ staffId: id, projectName: row.name, date: row.date });
    }
  }
  return out;
}
