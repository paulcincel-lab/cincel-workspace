import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { getAppOrigin } from "@/lib/auth/safe-return-to";
import { db } from "@/lib/db/client";
import { sendMail } from "@/lib/email";
import { vacacionesDecisionEmail, vacacionesSolicitudEmail } from "@/lib/email/templates";
import { notify } from "@/lib/notifications/notify";
import { recordChange, recordComment } from "@/lib/repositories/history-repository";
import * as ledgerRepository from "@/lib/repositories/vacation-ledger-repository";
import { getVacationPolicy } from "@/lib/repositories/vacation-policy-repository";
import * as vacationsRepository from "@/lib/repositories/vacations-repository";
import type { VacationRequestRow } from "@/lib/repositories/vacations-repository";
import { filterDeciders } from "@/lib/vacations/approvers";
import { canUserDecideRequest } from "@/lib/vacations/approver-routing";
import { getStaffLeader } from "@/lib/repositories/staff-leader-repository";
import { assertVacationDecider } from "@/lib/vacations/reads";
import { nextStatusAfterDecision } from "@/lib/vacations/team-time-off";

/**
 * The decision on a time-off request (#1192), with the two approval levels.
 *
 * - A rejection ends the request at either level and always carries a note.
 * - A first approval of a request longer than `approval.secondLevelAboveDays`
 *   leaves it `en_segunda_revision`; a different decider approves or rejects it.
 * - The final approval writes the `tomado` ledger row (when the type deducts
 *   vacation), keyed by the request so a repeat never counts twice.
 * - Every change is written to `history_events`.
 *
 * Authorization is re-checked here: `canDecideVacations`, never the
 * requester, and never the same person at both levels.
 */

const VACATIONS_PATH = "/biblioteca/vacaciones";

function daysLabel(days: number): string {
  return days === 1 ? "1 día" : `${days} días`;
}

function logFailure(msg: string, error: unknown, extra: Record<string, unknown> = {}): void {
  console.error(JSON.stringify({ msg, ...extra, error: error instanceof Error ? error.message : String(error) }));
}

export type DecisionOutcome = {
  row: VacationRequestRow;
  /** Notifications and emails; run after the response (`after()`), never inside the transaction. */
  afterCommit: () => Promise<void>;
};

export async function decideTimeOffRequest(
  user: AuthenticatedUser,
  input: { id: string; decision: "aprobada" | "rechazada"; note?: string | undefined },
): Promise<DecisionOutcome> {
  assertVacationDecider(user);
  const note = input.note?.trim() ? input.note.trim() : null;
  if (input.decision === "rechazada" && !note) throw new Error("INVALID: note");
  const actorId = user.member.id;

  const { row, before, movedToSecondLevel } = await db.transaction(async (tx) => {
    const current = await vacationsRepository.lockVacationRequest(tx, input.id);
    if (!current) throw new Error("NOT_FOUND");
    if (current.staffId === actorId) throw new Error("FORBIDDEN");
    if (current.status !== "pendiente" && current.status !== "en_segunda_revision") throw new Error("INVALID: status");
    const secondReview = current.status === "en_segunda_revision";
    if (secondReview && current.decidedBy === actorId) throw new Error("FORBIDDEN");

    const policy = await getVacationPolicy(tx);
    // The policy decides who may decide (permiso / direccion / lider_directo); re-checked inside the transaction.
    if (!(await canUserDecideRequest(policy.approval.approver, user, current.staffId, secondReview ? "second" : "first"))) {
      throw new Error("FORBIDDEN");
    }
    const status = nextStatusAfterDecision({
      status: current.status,
      decision: input.decision,
      days: current.days,
      secondLevelAboveDays: policy.approval.secondLevelAboveDays,
    });

    const now = new Date();
    const patch = secondReview
      ? { status, secondDecidedBy: actorId, secondDecidedAt: now, decisionNote: note ?? current.decisionNote }
      : { status, decidedBy: actorId, decidedAt: now, decisionNote: note };
    const updated = await vacationsRepository.updateVacationRequest(tx, current.id, patch);

    if (status === "aprobada") {
      const type = current.absenceTypeId ? await ledgerRepository.getAbsenceType(current.absenceTypeId, tx) : null;
      const deducts = type ? type.deductsVacation : current.kind === "vacaciones";
      if (deducts) {
        await ledgerRepository.appendLedgerEntries(
          [
            {
              staffId: current.staffId,
              kind: "tomado",
              days: -current.days,
              effectiveOn: current.fromDate,
              expiresOn: null,
              requestId: current.id,
              reason: null,
              createdBy: actorId,
              sourceKey: `tomado:${current.id}`,
            },
          ],
          tx,
        );
      }
    }

    await recordChange(
      { entity: "vacation_request", entityId: current.id, actorId, field: "status", before: current.status, after: status },
      tx,
    );
    if (note) await recordComment({ entity: "vacation_request", entityId: current.id, actorId, comment: note }, tx);

    return { row: updated, before: current, movedToSecondLevel: status === "en_segunda_revision" };
  });

  return {
    row,
    afterCommit: () => (movedToSecondLevel ? notifySecondLevel(user, row, before.staffId) : notifyRequester(user, row)),
  };
}

/** In-app row + "vacaciones-solicitud" email to the other deciders: the request needs a second approval. */
async function notifySecondLevel(firstDecider: AuthenticatedUser, row: VacationRequestRow, requesterId: string): Promise<void> {
  const policy = await getVacationPolicy(db);
  const leader = await getStaffLeader(requesterId, db);
  const deciders = filterDeciders(policy.approval.approver, await vacationsRepository.listDeciders(db), {
    requesterLeaderId: leader?.leaderId ?? null,
    stage: "second",
  }).filter(
    (d) => d.id !== requesterId && d.id !== firstDecider.member.id,
  );
  if (deciders.length === 0) return;
  const requester = await vacationsRepository.getStaffForVacations(db, requesterId);
  const requesterName = requester?.name ?? "";
  try {
    await notify(
      db,
      deciders.map((d) => d.id),
      {
        kind: "sistema",
        title: `Segunda revisión de la solicitud de ${requesterName}`,
        body: `${row.fromDate} – ${row.toDate} · ${daysLabel(row.days)} · aprobó primero ${firstDecider.member.name}`,
        url: VACATIONS_PATH,
        dedupeKey: `vacaciones-solicitud:${row.id}:segunda`,
        actorId: firstDecider.member.id,
        force: { email: false },
      },
    );
  } catch (error) {
    logFailure("notify.failed", error, { kind: "sistema", count: deciders.length });
  }

  const origin = getAppOrigin();
  if (!origin) {
    console.error("[vacations] APP_ORIGIN is not set; the second review email was not sent");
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

/** In-app row + "vacaciones-decision" email to the requester, once the request is decided for good. */
async function notifyRequester(decider: AuthenticatedUser, row: VacationRequestRow): Promise<void> {
  const decision = row.status === "aprobada" ? "aprobada" : "rechazada";
  try {
    await notify(db, [row.staffId], {
      kind: "sistema",
      title: `Tu solicitud de vacaciones fue ${decision}`,
      body: `${row.fromDate} – ${row.toDate} · ${daysLabel(row.days)}${row.decisionNote ? ` · ${row.decisionNote}` : ""}`,
      url: VACATIONS_PATH,
      dedupeKey: `vacaciones-decision:${row.id}`,
      actorId: decider.member.id,
      force: { inApp: true, email: false },
    });
  } catch (error) {
    logFailure("notify.failed", error, { kind: "sistema", count: 1 });
  }

  const requester = await vacationsRepository.getStaffForVacations(db, row.staffId);
  if (!requester?.email) return;
  try {
    const mail = vacacionesDecisionEmail({
      decision,
      from: row.fromDate,
      to: row.toDate,
      days: row.days,
      approverName: decider.member.name,
      note: row.decisionNote ?? null,
    });
    await sendMail({ to: requester.email, ...mail });
  } catch (error) {
    logFailure("vacations.mail_failed", error, { template: "vacaciones-decision" });
  }
}
