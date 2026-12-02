"use server";

import { after } from "next/server";
import { z } from "zod";

import { toActionResult } from "@/lib/actions/action-result";
import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { getAppOrigin } from "@/lib/auth/safe-return-to";
import { requireCapabilityUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sendMail } from "@/lib/email";
import { vacacionesSolicitudEmail } from "@/lib/email/templates";
import { notify } from "@/lib/notifications/notify";
import { recordChange } from "@/lib/repositories/history-repository";
import { upsertDriveFile } from "@/lib/repositories/projects-repository";
import * as ledgerRepository from "@/lib/repositories/vacation-ledger-repository";
import { getVacationPolicy } from "@/lib/repositories/vacation-policy-repository";
import * as vacationsRepository from "@/lib/repositories/vacations-repository";
import type { VacationRequestRow } from "@/lib/repositories/vacations-repository";
import { getTimeTrackingSettings } from "@/lib/time-tracking/settings";
import type { ActionResult } from "@/lib/types/schedule";
import type {
  PendingVacationRequest,
  TeamAbsence,
  VacationKind,
  VacationRequest,
  VacationSettingsView,
} from "@/lib/types/redesign";
import { addDays, calendarDaysInRange, MAX_REQUEST_CALENDAR_DAYS, workDaysInRange } from "@/lib/vacations/balance";
import {
  assertVacationDecider,
  loadVacationSettingsView,
  readMyVacations,
  readPendingVacationRequests,
  readTeamAbsences,
  readVacationSettings,
  toVacationDto,
  vacationsToday,
  type MyVacations,
} from "@/lib/vacations/reads";
import { MAX_TIME_OFF_CALENDAR_DAYS, TimeOffRequestInputSchema, type TimeOffRequestInput } from "@/lib/vacations/time-off-inputs";
import { filterDeciders } from "@/lib/vacations/approvers";
import { getStaffLeader } from "@/lib/repositories/staff-leader-repository";
import { decideTimeOffRequest } from "@/lib/vacations/decide";
import { countVacationDays } from "@/lib/vacations/working-days";
import {
  TeamAbsencesInputSchema,
  UuidSchema,
  VacationDecisionSchema,
  VacationRequestInputSchema,
  VacationSettingsInputSchema,
  parseInput,
} from "@/lib/validation/redesign";

/**
 * Vacations (redesign BE §7.8, §8.8). The absence `kind` is returned only to
 * the requester and to `canDecideVacations`; everyone else gets "ausencia".
 * The reads live in `lib/vacations/reads.ts`. The writes return
 * `ActionResult` (production strips thrown messages) and revalidate no
 * path: the client updates its query cache (Query Migration Phase 8).
 */

const VACATIONS_PATH = "/biblioteca/vacaciones";
const DecisionNoteSchema = z.string().trim().max(1000).optional();

async function requireDecider(): Promise<AuthenticatedUser> {
  const user = await requireCapabilityUser();
  assertVacationDecider(user);
  return user;
}

function daysLabel(days: number): string {
  return days === 1 ? "1 día" : `${days} días`;
}

function logFailure(msg: string, error: unknown, extra: Record<string, unknown> = {}): void {
  console.error(
    JSON.stringify({ msg, ...extra, error: error instanceof Error ? error.message : String(error) }),
  );
}

/** In-app row + "vacaciones-solicitud" email to every decider but the requester; never the kind (BE §8.8). */
async function notifyDecidersOfRequest(requester: AuthenticatedUser, row: VacationRequestRow): Promise<void> {
  const policy = await getVacationPolicy(db);
  const leader = await getStaffLeader(row.staffId, db);
  const deciders = filterDeciders(policy.approval.approver, await vacationsRepository.listDeciders(db), {
    requesterLeaderId: leader?.leaderId ?? null,
    stage: "first",
  }).filter(
    (d) => d.id !== row.staffId,
  );
  if (deciders.length === 0) return;
  const requesterName = requester.member.name;
  const title = `Nueva solicitud de ausencia de ${requesterName}`;
  try {
    await notify(
      db,
      deciders.map((d) => d.id),
      {
        kind: "sistema",
        title,
        body: `${row.fromDate} – ${row.toDate} · ${daysLabel(row.days)}`,
        url: VACATIONS_PATH,
        dedupeKey: `vacaciones-solicitud:${row.id}`,
        actorId: row.staffId,
        // The templated email below is the email channel of this notification.
        force: { email: false },
      },
    );
  } catch (error) {
    logFailure("notify.failed", error, { kind: "sistema", count: deciders.length });
  }

  const origin = getAppOrigin();
  if (!origin) {
    console.error("[vacations] APP_ORIGIN is not set; the request email was not sent");
    return;
  }
  const mail = vacacionesSolicitudEmail({
    requesterName,
    from: row.fromDate,
    to: row.toDate,
    days: row.days,
    url: `${origin}${VACATIONS_PATH}`,
  });
  for (const decider of deciders) {
    if (!decider.email) continue;
    try {
      await sendMail({ to: decider.email, ...mail });
    } catch (error) {
      logFailure("vacations.mail_failed", error, { template: "vacaciones-solicitud" });
    }
  }
}

/** The caller's balance and requests of the current year. Auth: owner. */
export async function fetchMyVacationsAction(): Promise<MyVacations> {
  return readMyVacations(await requireCapabilityUser());
}

/** Request of the old form (`kind`) or of "Solicitar tiempo libre" (`absenceTypeId`). */
export type RequestVacationInput =
  | { from: string; to: string; kind: VacationKind; comment?: string }
  | TimeOffRequestInput;

/**
 * Notifies deciders (`sistema`). Errors: `INVALID` (to < from; too long; 0 work
 * days), `OVERLAP`; a request with `absenceTypeId` also fails with
 * `ATTACHMENT_REQUIRED`, `DURATION_NOT_ALLOWED` and `NOTICE_REQUIRED`.
 */
export async function requestVacationAction(
  ...args: Parameters<typeof requestVacationActionImpl>
): Promise<ActionResult<VacationRequest>> {
  return toActionResult(() => requestVacationActionImpl(...args));
}

async function requestVacationActionImpl(input: RequestVacationInput): Promise<VacationRequest> {
  if (typeof input === "object" && input !== null && "absenceTypeId" in input && input.absenceTypeId !== undefined) {
    return requestTimeOff(input);
  }
  return requestLegacyVacation(input as Extract<RequestVacationInput, { kind: VacationKind }>);
}

async function requestTimeOff(input: TimeOffRequestInput): Promise<VacationRequest> {
  const user = await requireCapabilityUser();
  const parsed = parseInput(TimeOffRequestInputSchema, input);
  const staffId = user.member.id;

  const type = await ledgerRepository.getAbsenceType(parsed.absenceTypeId);
  if (!type || !type.active) throw new Error("INVALID: absenceTypeId");
  if (parsed.duration === "medio_dia" && !type.allowsHalfDay) throw new Error("DURATION_NOT_ALLOWED");
  if (parsed.duration === "horas" && !type.allowsHours) throw new Error("DURATION_NOT_ALLOWED");
  if (type.requiresAttachment && !parsed.attachment) throw new Error("ATTACHMENT_REQUIRED");
  if (calendarDaysInRange(parsed.from, parsed.to) > MAX_TIME_OFF_CALENDAR_DAYS) throw new Error("INVALID: to");

  const [settings, holidays, policy] = await Promise.all([
    getTimeTrackingSettings(),
    ledgerRepository.listHolidays({ from: parsed.from, to: parsed.to }),
    getVacationPolicy(db),
  ]);
  const days = countVacationDays({
    from: parsed.from,
    to: parsed.to,
    duration: parsed.duration,
    ...(parsed.half ? { half: parsed.half } : {}),
    ...(parsed.fromTime ? { fromTime: parsed.fromTime } : {}),
    ...(parsed.toTime ? { toTime: parsed.toTime } : {}),
    workDays: settings.workDays,
    hoursPerDay: settings.hoursPerDay,
    holidays,
  });
  if (!(days > 0)) throw new Error("INVALID: days");

  // Minimum notice does not apply to a type that needs a supporting document (an incapacidad cannot be announced).
  const notice = policy.approval.minNoticeDays;
  if (notice > 0 && !type.requiresAttachment && parsed.from < addDays(vacationsToday(), notice)) {
    throw new Error("NOTICE_REQUIRED");
  }

  const attachmentId = parsed.attachment
    ? await upsertDriveFile({ ...parsed.attachment, syncedAt: parsed.attachment.syncedAt ?? new Date().toISOString() })
    : null;

  const row = await db.transaction(async (tx) => {
    await vacationsRepository.lockStaffVacations(tx, staffId);
    const overlaps = await vacationsRepository.findOwnOverlaps(tx, staffId, { from: parsed.from, to: parsed.to });
    if (overlaps.length > 0) throw new Error("OVERLAP");
    const created = await vacationsRepository.insertVacationRequest(tx, {
      staffId,
      fromDate: parsed.from,
      toDate: parsed.to,
      // A type with a legacy kind rewrites this (trigger); the others keep it.
      kind: type.legacyKind ?? "personal",
      absenceTypeId: type.id,
      comment: parsed.comment?.trim() ?? "",
      days,
      duration: parsed.duration,
      half: parsed.duration === "medio_dia" ? (parsed.half ?? null) : null,
      fromTime: parsed.duration === "horas" ? (parsed.fromTime ?? null) : null,
      toTime: parsed.duration === "horas" ? (parsed.toTime ?? null) : null,
      attachmentId,
    });
    await recordChange(
      { entity: "vacation_request", entityId: created.id, actorId: staffId, field: "status", before: null, after: "pendiente" },
      tx,
    );
    return created;
  });

  after(() => notifyDecidersOfRequest(user, row));
  return toVacationDto(row);
}

async function requestLegacyVacation(input: { from: string; to: string; kind: VacationKind; comment?: string }): Promise<VacationRequest> {
  const user = await requireCapabilityUser();
  const parsed = parseInput(VacationRequestInputSchema, input);
  if (calendarDaysInRange(parsed.from, parsed.to) > MAX_REQUEST_CALENDAR_DAYS) throw new Error("INVALID: to");
  const settings = await getTimeTrackingSettings();
  const days = workDaysInRange(parsed.from, parsed.to, settings.workDays);
  if (days === 0) throw new Error("INVALID: days");
  const staffId = user.member.id;

  const row = await db.transaction(async (tx) => {
    await vacationsRepository.lockStaffVacations(tx, staffId);
    const overlaps = await vacationsRepository.findOwnOverlaps(tx, staffId, { from: parsed.from, to: parsed.to });
    if (overlaps.length > 0) throw new Error("OVERLAP");
    const created = await vacationsRepository.insertVacationRequest(tx, {
      staffId,
      fromDate: parsed.from,
      toDate: parsed.to,
      kind: parsed.kind,
      comment: parsed.comment?.trim() ?? "",
      days,
    });
    await recordChange(
      { entity: "vacation_request", entityId: created.id, actorId: staffId, field: "status", before: null, after: "pendiente" },
      tx,
    );
    return created;
  });

  after(() => notifyDecidersOfRequest(user, row));
  return toVacationDto(row);
}

/** → cancelada (pendiente, en segunda revisión, or aprobada starting in the future; an approved one returns its days). Errors: `NOT_FOUND`, `FORBIDDEN`, `STARTED`. */
export async function cancelVacationRequestAction(
  ...args: Parameters<typeof cancelVacationRequestActionImpl>
): Promise<ActionResult<void>> {
  return toActionResult(() => cancelVacationRequestActionImpl(...args));
}

async function cancelVacationRequestActionImpl(id: string): Promise<void> {
  const user = await requireCapabilityUser();
  const requestId = parseInput(UuidSchema, id);
  const now = vacationsToday();

  await db.transaction(async (tx) => {
    const row = await vacationsRepository.lockVacationRequest(tx, requestId);
    if (!row) throw new Error("NOT_FOUND");
    if (row.staffId !== user.member.id) throw new Error("FORBIDDEN");
    if (row.status === "aprobada") {
      if (row.fromDate <= now) throw new Error("STARTED");
    } else if (row.status !== "pendiente" && row.status !== "en_segunda_revision") {
      throw new Error("INVALID: status");
    }
    await vacationsRepository.updateVacationRequest(tx, row.id, { status: "cancelada" });
    // The days of an approved request that has not started go back to the balance: its `tomado` rows leave the ledger.
    if (row.status === "aprobada") {
      const returned = await ledgerRepository.deleteLedgerEntriesForRequest(row.id, "tomado", tx);
      if (!returned.ok) throw new Error("INVALID: ledger");
    }
    await recordChange(
      { entity: "vacation_request", entityId: row.id, actorId: user.member.id, field: "status", before: row.status, after: "cancelada" },
      tx,
    );
  });
}

/** Pending requests, oldest first ("Solicitudes del equipo"). Auth: `canDecideVacations`. Errors: `FORBIDDEN`. */
export async function fetchPendingVacationRequestsAction(): Promise<PendingVacationRequest[]> {
  return readPendingVacationRequests(await requireCapabilityUser());
}

/**
 * Approve or reject; notifies the requester (in-app + email), or the second
 * approver when the request is long enough to need one. Rejecting needs a
 * note. Auth: `canDecideVacations`, never the requester or the same person
 * twice. Errors: `FORBIDDEN`, `NOT_FOUND`, `INVALID` (status, note).
 */
export async function decideVacationAction(
  ...args: Parameters<typeof decideVacationActionImpl>
): Promise<ActionResult<VacationRequest>> {
  return toActionResult(() => decideVacationActionImpl(...args));
}

async function decideVacationActionImpl(
  id: string,
  decision: "aprobada" | "rechazada",
  note?: string,
): Promise<VacationRequest> {
  const user = await requireDecider();
  const requestId = parseInput(UuidSchema, id);
  const status = parseInput(VacationDecisionSchema, decision);
  const cleanNote = parseInput(DecisionNoteSchema, note);

  // Two approval levels, the ledger row, history and notifications live in `decideTimeOffRequest`.
  const { row, afterCommit } = await decideTimeOffRequest(user, { id: requestId, decision: status, note: cleanNote });
  after(afterCommit);
  return toVacationDto(row);
}

/** Approved absences of the month (pending too for deciders). Auth: staff. Errors: `INVALID`. */
export async function fetchTeamAbsencesAction(input: { month: string }): Promise<TeamAbsence[]> {
  const user = await requireCapabilityUser();
  const { month } = parseInput(TeamAbsencesInputSchema, input);
  return readTeamAbsences(user, month);
}

/** Org default and per-person overrides (active staff). Auth: `canDecideVacations`. Errors: `FORBIDDEN`. */
export async function fetchVacationSettingsAction(): Promise<VacationSettingsView> {
  return readVacationSettings(await requireCapabilityUser());
}

/** Auth: `canDecideVacations`. Errors: `FORBIDDEN`, `INVALID`. */
export async function saveVacationSettingsAction(
  ...args: Parameters<typeof saveVacationSettingsActionImpl>
): Promise<ActionResult<VacationSettingsView>> {
  return toActionResult(() => saveVacationSettingsActionImpl(...args));
}

async function saveVacationSettingsActionImpl(input: {
  daysPerYear: number;
  overrides: { staffId: string; days: number | null }[];
}): Promise<VacationSettingsView> {
  await requireDecider();
  const parsed = parseInput(VacationSettingsInputSchema, input);
  const ids = [...new Set(parsed.overrides.map((o) => o.staffId))];
  const known = await vacationsRepository.existingStaffIds(db, ids);
  if (ids.some((staffId) => !known.has(staffId))) throw new Error("INVALID: overrides");

  await db.transaction((tx) => vacationsRepository.saveVacationSettings(tx, parsed));

  return loadVacationSettingsView();
}
