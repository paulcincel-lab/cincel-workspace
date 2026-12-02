import "server-only";

import { db } from "@/lib/db/client";
import * as ledgerRepository from "@/lib/repositories/vacation-ledger-repository";
import * as policyRepository from "@/lib/repositories/vacation-policy-repository";
import * as vacationsRepository from "@/lib/repositories/vacations-repository";
import type { VacationRequestRow } from "@/lib/repositories/vacations-repository";
import { getTimeTrackingSettings } from "@/lib/time-tracking/settings";
import type { AbsenceType } from "@/lib/types/vacations-v2";
import { loadPersonBalances, pendingDeductingDays } from "@/lib/vacations/person-balances";
import { vacationsToday } from "@/lib/vacations/reads";
import type { MyTimeOff, TimeOffRequest } from "@/lib/vacations/time-off";

/** The key of the type "Permiso con goce" (seeded); its hours show as their own card. */
const PERMISO_CON_GOCE_KEY = "permiso_con_goce";

function hhmm(time: string | null): string | null {
  return time ? time.slice(0, 5) : null;
}

export function toTimeOffRequest(
  row: VacationRequestRow,
  types: Map<string, AbsenceType>,
  attachmentNames: Map<string, string | null>,
): TimeOffRequest {
  const type = row.absenceTypeId ? types.get(row.absenceTypeId) : undefined;
  return {
    id: row.id,
    from: row.fromDate,
    to: row.toDate,
    absenceTypeId: row.absenceTypeId,
    typeName: type?.name ?? { vacaciones: "Vacaciones", personal: "Permiso con goce", enfermedad: "Incapacidad (IMSS)" }[row.kind],
    days: row.days,
    duration: row.duration,
    half: row.half,
    fromTime: hhmm(row.fromTime),
    toTime: hhmm(row.toTime),
    status: row.status,
    comment: row.comment,
    decisionNote: row.decisionNote,
    attachmentName: row.attachmentId ? (attachmentNames.get(row.attachmentId) ?? null) : null,
    hasAttachment: row.attachmentId !== null,
  };
}

/**
 * What "Mi tiempo libre" shows for `staffId` (the signed-in person: the caller
 * passes the session's id, never a request value): the ledger balance, the
 * hours of paid permits, the active absence types, the year's holidays, the
 * approval rules and the requests of the year, newest first.
 */
export async function readMyTimeOff(staffId: string): Promise<MyTimeOff> {
  const today = vacationsToday();
  const year = Number(today.slice(0, 4));
  const [rows, settings, policy, people, entries, allTypes, holidays] = await Promise.all([
    vacationsRepository.listVacationRequests(db, { from: `${year}-01-01`, to: `${year}-12-31`, staffIds: [staffId] }),
    getTimeTrackingSettings(),
    policyRepository.getVacationPolicy(db),
    policyRepository.listBalancePeople(db),
    ledgerRepository.listLedgerEntries(staffId, db),
    ledgerRepository.listAbsenceTypes({}, db),
    ledgerRepository.listHolidays({ from: `${year}-01-01`, to: `${year + 1}-12-31` }, db),
  ]);
  const typeById = new Map(allTypes.map((t) => [t.id, t]));
  const attachmentNames = await vacationsRepository.listDriveFileNames(
    db,
    rows.map((r) => r.attachmentId).filter((id): id is string => id !== null),
  );

  // Days of open requests that come off the vacation balance.
  const pendingDays = pendingDeductingDays(rows, new Map(allTypes.map((t) => [t.id, t.deductsVacation])));

  // Without a hire date this is the old balance; with one (and its opening entry), the ledger.
  const person = people.find((p) => p.staffId === staffId) ?? { staffId, startDate: null, overrideDays: null };
  const resolved = await loadPersonBalances({ people: [person], entries, policy, today, pendingDays: new Map([[staffId, pendingDays]]) });
  const balance = resolved.get(staffId)!.balance;

  const permisoIds = new Set(allTypes.filter((t) => t.key === PERMISO_CON_GOCE_KEY).map((t) => t.id));
  const permisoDays = rows
    .filter((r) => r.status === "aprobada" && r.toDate <= today && r.absenceTypeId !== null && permisoIds.has(r.absenceTypeId))
    .reduce((sum, r) => sum + r.days, 0);

  const requests = [...rows]
    .sort((a, b) => (a.fromDate === b.fromDate ? 0 : a.fromDate < b.fromDate ? 1 : -1))
    .map((row) => toTimeOffRequest(row, typeById, attachmentNames));

  return {
    staffId,
    today,
    year,
    balance,
    permisos: {
      hoursTaken: Math.round(permisoDays * settings.hoursPerDay * 100) / 100,
      hoursPerDay: settings.hoursPerDay,
    },
    types: allTypes.filter((t) => t.active),
    holidays,
    workDays: settings.workDays,
    hoursPerDay: settings.hoursPerDay,
    approval: {
      approver: policy.approval.approver,
      secondLevelAboveDays: policy.approval.secondLevelAboveDays,
      minNoticeDays: policy.approval.minNoticeDays,
    },
    requests,
  };
}
