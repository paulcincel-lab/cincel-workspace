import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { canDecideVacations } from "@/lib/auth/permissions";
import { localIsoDate } from "@/lib/dashboard/task-trend";
import { db } from "@/lib/db/client";
import { listAbsenceTypes, listLedgerEntries } from "@/lib/repositories/vacation-ledger-repository";
import { getVacationPolicy, listBalancePeople } from "@/lib/repositories/vacation-policy-repository";
import * as vacationsRepository from "@/lib/repositories/vacations-repository";
import type { VacationRequestRow } from "@/lib/repositories/vacations-repository";
import { TIME_TRACKING_TIME_ZONE } from "@/lib/time-tracking/settings";
import type {
  PendingVacationRequest,
  TeamAbsence,
  VacationBalance,
  VacationRequest,
  VacationSettingsView,
} from "@/lib/types/redesign";
import { canDecideUnderApprover } from "@/lib/vacations/approvers";
import { loadRoutes } from "@/lib/vacations/approver-routing";
import { monthRange } from "@/lib/vacations/balance";
import { loadPersonBalances, pendingDeductingDays } from "@/lib/vacations/person-balances";

/**
 * The vacation reads (redesign BE §7.8) as `(user, input) => data`: the
 * actions in `lib/actions/vacations-actions.ts` call them after the session
 * check and the Mis vacaciones loader (`lib/loaders/biblioteca.ts`) calls
 * them directly with the page's viewer. Read-only: no writes, no
 * revalidation. The absence `kind` is returned only to the requester and to
 * `canDecideVacations`; everyone else gets "ausencia".
 */

export type MyVacations = { balance: VacationBalance; requests: VacationRequest[] };

export function toVacationDto(row: VacationRequestRow): VacationRequest {
  return {
    id: row.id,
    from: row.fromDate,
    to: row.toDate,
    kind: row.kind,
    comment: row.comment,
    status: row.status,
  };
}

/** Today (YYYY-MM-DD) in the organization's time zone. */
export function vacationsToday(): string {
  return localIsoDate(new Date(), TIME_TRACKING_TIME_ZONE);
}

/** `FORBIDDEN` unless the viewer may decide vacations. */
export function assertVacationDecider(user: AuthenticatedUser): void {
  if (!canDecideVacations(user)) throw new Error("FORBIDDEN");
}

/** The viewer's balance and requests of the current year, newest first. */
export async function readMyVacations(user: AuthenticatedUser): Promise<MyVacations> {
  const staffId = user.member.id;
  const now = vacationsToday();
  const year = now.slice(0, 4);
  const [rows, people, entries, policy, types] = await Promise.all([
    vacationsRepository.listVacationRequests(db, { from: `${year}-01-01`, to: `${year}-12-31`, staffIds: [staffId] }),
    listBalancePeople(db),
    listLedgerEntries(staffId, db),
    getVacationPolicy(db),
    listAbsenceTypes({}, db),
  ]);
  const person = people.find((p) => p.staffId === staffId) ?? { staffId, startDate: null, overrideDays: null };
  // Same source as Mi tiempo libre: the old balance without a hire date, the ledger with one.
  const deductsByType = new Map(types.map((t) => [t.id, t.deductsVacation]));
  const pendingDays = pendingDeductingDays(rows, deductsByType);
  const resolved = (
    await loadPersonBalances({ people: [person], entries, policy, today: now, pendingDays: new Map([[staffId, pendingDays]]) })
  ).get(staffId);
  const ledger = resolved?.balance;
  const balance: VacationBalance = ledger
    ? { entitled: ledger.daysPerYear, taken: ledger.taken, pending: ledger.pending, available: ledger.available }
    : { entitled: 0, taken: 0, pending: 0, available: 0 };
  const requests = [...rows]
    .sort((a, b) => (a.fromDate === b.fromDate ? 0 : a.fromDate < b.fromDate ? 1 : -1))
    .map(toVacationDto);
  return { balance, requests };
}

/** Approved absences of `month` ("YYYY-MM", already validated); pending ones too for deciders. */
export async function readTeamAbsences(user: AuthenticatedUser, month: string): Promise<TeamAbsence[]> {
  const decider = canDecideVacations(user);
  const rows = await vacationsRepository.listTeamRequests(
    db,
    monthRange(month),
    decider ? ["aprobada", "pendiente"] : ["aprobada"],
  );
  return rows.map((r) => ({
    staffId: r.staffId,
    name: r.name,
    from: r.fromDate,
    to: r.toDate,
    kind: decider || r.staffId === user.member.id ? r.kind : "ausencia",
  }));
}

/** Pending requests of other people, oldest first. `FORBIDDEN` for a non-decider. */
export async function readPendingVacationRequests(user: AuthenticatedUser): Promise<PendingVacationRequest[]> {
  assertVacationDecider(user);
  // Under "direccion" only Dirección sees the queue; the others get an empty list.
  const policy = await getVacationPolicy(db);
  if (!canDecideUnderApprover(policy.approval.approver, user.access)) return [];
  // A decider never decides their own request, so it is not listed here.
  const rows = await vacationsRepository.listPendingRequests(db, { excludeStaffId: user.member.id });
  // Under "lider_directo" only the requests routed to this person (their reports, or the Dirección fallback).
  let visible = rows;
  if (policy.approval.approver === "lider_directo") {
    const routeOf = await loadRoutes(rows.map((r) => r.staffId));
    visible = rows.filter((r) =>
      canDecideUnderApprover(policy.approval.approver, user.access, {
        actorId: user.member.id,
        route: routeOf(r.staffId, r.status === "en_segunda_revision" ? "second" : "first"),
      }),
    );
  }
  return visible.map((r) => ({ ...toVacationDto(r), staffId: r.staffId, name: r.name, days: r.days }));
}

/** Org default and per-person overrides (active staff). `FORBIDDEN` for a non-decider. */
export async function readVacationSettings(user: AuthenticatedUser): Promise<VacationSettingsView> {
  assertVacationDecider(user);
  return loadVacationSettingsView();
}

/** The settings view without the capability check (after a save that already checked it). */
export async function loadVacationSettingsView(): Promise<VacationSettingsView> {
  const [daysPerYear, overrides] = await Promise.all([
    vacationsRepository.getOrgDaysPerYear(db),
    vacationsRepository.listVacationOverrides(db),
  ]);
  return { daysPerYear, overrides };
}
