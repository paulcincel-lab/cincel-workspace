import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { canDecideVacations } from "@/lib/auth/permissions";
import { db } from "@/lib/db/client";
import { listAbsenceTypes, listHolidays, listLedgerEntriesFor } from "@/lib/repositories/vacation-ledger-repository";
import { getVacationPolicy, listBalancePeople } from "@/lib/repositories/vacation-policy-repository";
import {
  listDeliveriesFor,
  listQueueRequests,
  listRequestsInRange,
  listTeamPeople,
  staffNamesById,
  type TimeOffRequestRow,
} from "@/lib/repositories/team-time-off-repository";
import { getTimeTrackingSettings } from "@/lib/time-tracking/settings";
import type { AbsenceType } from "@/lib/types/vacations-v2";
import { canDecideUnderApprover } from "@/lib/vacations/approvers";
import { loadRoutes } from "@/lib/vacations/approver-routing";
import { monthRange } from "@/lib/vacations/balance";
import { loadPersonBalances } from "@/lib/vacations/person-balances";
import { vacationsToday } from "@/lib/vacations/reads";
import {
  areaConflicts,
  deliveryConflicts,
  isAbsenceVisible,
  maskAbsenceType,
  typeColorSlot,
  type AbsenceTypeLegend,
  type TeamAbsenceEntry,
  type TeamTimeOffData,
  type TeamTimeOffViewer,
  type TimeOffQueueItem,
} from "@/lib/vacations/team-time-off";

/** The type of a request: its `absence_type_id`, or the seeded type of its legacy `kind`. */
function typeOfRequest(row: TimeOffRequestRow, types: AbsenceType[]): AbsenceType | null {
  if (row.absenceTypeId) return types.find((t) => t.id === row.absenceTypeId) ?? null;
  return types.find((t) => t.legacyKind === row.kind) ?? null;
}

const OPEN_STATUSES = ["pendiente", "en_segunda_revision", "aprobada"] as const;

/**
 * Tiempo libre del equipo for `month` ("YYYY-MM", already validated): the
 * team calendar for every staff member and, for `canDecideVacations`, the
 * queue of requests waiting for a decision with their conflicts. The absence
 * type reaches only the requester and the deciders (privacy rule of #1192);
 * for everyone else it is null here, in the loader, never in a component.
 */
export async function readTeamTimeOff(user: AuthenticatedUser, month: string): Promise<TeamTimeOffData> {
  const viewer: TeamTimeOffViewer = { staffId: user.member.id, canDecide: canDecideVacations(user) };
  const range = monthRange(month);

  const [settings, policy, types, people, holidays, monthRows, queueRows] = await Promise.all([
    getTimeTrackingSettings(),
    getVacationPolicy(db),
    listAbsenceTypes({}, db),
    listTeamPeople(db),
    listHolidays(range, db),
    listRequestsInRange(range, [...OPEN_STATUSES], db),
    viewer.canDecide ? listQueueRequests(db) : Promise.resolve([] as TimeOffRequestRow[]),
  ]);

  const calendarHolidays = holidays.map((h) => ({ date: h.date, name: h.name, halfDay: h.halfDay }));

  const absences: TeamAbsenceEntry[] = monthRows
    .filter((row) => isAbsenceVisible(viewer, { staffId: row.staffId, status: row.status as TeamAbsenceEntry["status"] }))
    .map((row) => {
      const type = typeOfRequest(row, types);
      return maskAbsenceType(viewer, {
        id: row.id,
        staffId: row.staffId,
        from: row.fromDate,
        to: row.toDate,
        days: row.days,
        duration: row.duration,
        half: row.half,
        status: row.status as TeamAbsenceEntry["status"],
        typeId: type?.id ?? null,
        typeName: type?.name ?? null,
      });
    });

  // Legend: every active type for deciders, the types of the viewer's own absences otherwise.
  const orderedTypes = types.filter((t) => t.active || absences.some((a) => a.typeId === t.id));
  const visibleTypeIds = new Set(absences.map((a) => a.typeId).filter((id): id is string => id !== null));
  const legend: AbsenceTypeLegend[] = orderedTypes
    .map((t, index) => ({ id: t.id, name: t.name, colorSlot: typeColorSlot(index) }))
    .filter((t) => viewer.canDecide || visibleTypeIds.has(t.id));

  // Under "lider_directo" the queue holds only the requests routed to the viewer.
  let routedRows = queueRows;
  if (viewer.canDecide && policy.approval.approver === "lider_directo") {
    const routeOf = await loadRoutes(queueRows.map((r) => r.staffId));
    routedRows = queueRows.filter((r) =>
      canDecideUnderApprover(policy.approval.approver, user.access, {
        actorId: user.member.id,
        route: routeOf(r.staffId, r.status === "en_segunda_revision" ? "second" : "first"),
      }),
    );
  }
  const queue = viewer.canDecide && canDecideUnderApprover(policy.approval.approver, user.access)
    ? await buildQueue({ viewer, queueRows: routedRows, types, people, policy, workDays: settings.workDays, holidays: calendarHolidays })
    : [];

  return {
    viewer,
    month,
    workDays: settings.workDays,
    holidays: calendarHolidays,
    people,
    absences,
    types: legend,
    queue,
    maxAreaOut: policy.approval.maxAreaOut,
  };
}

async function buildQueue(input: {
  viewer: TeamTimeOffViewer;
  queueRows: TimeOffRequestRow[];
  types: AbsenceType[];
  people: TeamTimeOffData["people"];
  policy: Awaited<ReturnType<typeof getVacationPolicy>>;
  workDays: number[];
  holidays: TeamTimeOffData["holidays"];
}): Promise<TimeOffQueueItem[]> {
  const { viewer, queueRows, types, people, policy, workDays, holidays } = input;
  if (queueRows.length === 0) return [];

  const from = queueRows.reduce((min, r) => (r.fromDate < min ? r.fromDate : min), queueRows[0]!.fromDate);
  const to = queueRows.reduce((max, r) => (r.toDate > max ? r.toDate : max), queueRows[0]!.toDate);
  const staffIds = [...new Set(queueRows.map((r) => r.staffId))];
  const deciderIds = [...new Set(queueRows.map((r) => r.decidedBy).filter((id): id is string => !!id))];
  const today = vacationsToday();

  const [overlapping, deliveries, names, ledger, balancePeople] = await Promise.all([
    listRequestsInRange({ from, to }, [...OPEN_STATUSES], db),
    listDeliveriesFor({ from, to }, staffIds, db),
    staffNamesById(deciderIds, db),
    listLedgerEntriesFor(staffIds, db),
    listBalancePeople(db),
  ]);
  const balanceOf = await loadPersonBalances({
    people: balancePeople.filter((p) => staffIds.includes(p.staffId)),
    entries: ledger,
    policy,
    today,
    pendingDays: new Map(
      staffIds.map((id) => [
        id,
        queueRows
          .filter((r) => r.staffId === id && (typeOfRequest(r, types)?.deductsVacation ?? r.kind === "vacaciones"))
          .reduce((sum, r) => sum + r.days, 0),
      ]),
    ),
  });
  const personOf = new Map(people.map((p) => [p.staffId, p]));

  return queueRows.map((row): TimeOffQueueItem => {
    const person = personOf.get(row.staffId);
    const type = typeOfRequest(row, types);
    const deducts = type ? type.deductsVacation : row.kind === "vacaciones";

    const others = overlapping.filter((o) => o.staffId !== row.staffId && o.id !== row.id);
    const conflicts = [
      ...areaConflicts({
        request: { staffId: row.staffId, from: row.fromDate, to: row.toDate },
        people,
        others: others.map((o) => ({ staffId: o.staffId, from: o.fromDate, to: o.toDate })),
        workDays,
        holidays,
        maxAreaOut: policy.approval.maxAreaOut,
      }),
      ...deliveryConflicts(
        { from: row.fromDate, to: row.toDate },
        deliveries.filter((d) => d.staffId === row.staffId),
      ),
    ];

    // The balance if this request and the person's other waiting requests that deduct vacation are approved.
    let balanceAfter: number | null = null;
    if (deducts) {
      balanceAfter = balanceOf.get(row.staffId)?.balance.available ?? null;
    }

    const second = row.status === "en_segunda_revision";
    const secondLevel = policy.approval.secondLevelAboveDays;
    return {
      id: row.id,
      staffId: row.staffId,
      name: person?.name ?? "",
      puesto: person?.puesto ?? null,
      areas: person?.areas ?? [],
      from: row.fromDate,
      to: row.toDate,
      days: row.days,
      duration: row.duration,
      half: row.half,
      fromTime: row.fromTime ? row.fromTime.slice(0, 5) : null,
      toTime: row.toTime ? row.toTime.slice(0, 5) : null,
      comment: row.comment,
      typeId: type?.id ?? null,
      typeName: type?.name ?? null,
      hasAttachment: row.attachmentId !== null,
      status: second ? "en_segunda_revision" : "pendiente",
      level: second ? 2 : 1,
      sendsToSecondLevel: !second && secondLevel !== null && row.days > secondLevel,
      firstDeciderId: second ? row.decidedBy : null,
      firstDeciderName: second && row.decidedBy ? (names.get(row.decidedBy) ?? null) : null,
      requestedAt: row.createdAt.toISOString(),
      balanceAfter,
      conflicts,
      canDecide: row.staffId !== viewer.staffId && !(second && row.decidedBy === viewer.staffId),
    };
  });
}
