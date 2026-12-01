"use client";

import { useQueryClient } from "@tanstack/react-query";
import { TriangleAlertIcon } from "lucide-react";
import { useId, useState } from "react";

import { balanceAfterText, conflictText, durationText, requestSummary } from "@/components/biblioteca/team-time-off-format";
import { VACATION_STATUS_BADGE, VACATION_STATUS_LABEL } from "@/components/biblioteca/vacation-format";
import { FormDialog } from "@/components/patterns/FormDialog";
import { EmptyState } from "@/components/shell/EmptyState";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { Card, CardContent } from "@/components/ui/shadcn/card";
import { Label } from "@/components/ui/shadcn/label";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { decideVacationAction } from "@/lib/actions/vacations-actions";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { VACATIONS_ABSENCES_PREFIX } from "@/lib/query/options/biblioteca";
import { VACATIONS_TEAM_PREFIX } from "@/lib/query/options/vacations-team";
import type { VacationRequest } from "@/lib/types/redesign";
import type { TimeOffQueueItem } from "@/lib/vacations/team-time-off";

type Decision = "aprobada" | "rechazada";
type DecideVars = { request: TimeOffQueueItem; decision: Decision; note?: string };

const NOTE_MAX = 1000;
const STALE_CODES = ["INVALID", "NOT_FOUND"] as const;

const DIALOG_COPY: Record<Decision, { title: string; submit: string }> = {
  aprobada: { title: "Aprobar solicitud", submit: "Aprobar" },
  rechazada: { title: "Rechazar solicitud", submit: "Rechazar" },
};

function decide({ request, decision, note }: DecideVars) {
  return decideVacationAction(request.id, decision, note);
}

/** The keys a decision changes: the team calendar and queue, everyone's absences, the old pending list, Personas and Inicio. */
export function teamDecisionInvalidations(vars: DecideVars) {
  return [
    VACATIONS_TEAM_PREFIX,
    VACATIONS_ABSENCES_PREFIX,
    qk.vacations.pending(),
    qk.me.vacations(),
    qk.personas.equipo(),
    qk.personas.detail(vars.request.staffId),
    qk.inicio(),
  ] as const;
}

function decidedToast(decided: VacationRequest): string {
  if (decided.status === "rechazada") return "Solicitud rechazada";
  if (decided.status === "en_segunda_revision") return "Aprobada, queda en segunda revisión";
  return "Solicitud aprobada";
}

export type TeamTimeOffQueueProps = { queue: TimeOffQueueItem[] };

/**
 * "Por decidir": the requests waiting for a decision, each with the balance
 * afterwards and its conflicts (teammates of the same área out on the same
 * days, a project delivery in the range). Aprobar / Rechazar, where Rechazar
 * needs a note. A long request is approved in two levels: the first approval
 * leaves it in second review for another decider. Only rendered for
 * `canDecideVacations`.
 */
export function TeamTimeOffQueue({ queue }: TeamTimeOffQueueProps) {
  const headingId = useId();
  const noteId = useId();
  const client = useQueryClient();
  const [target, setTarget] = useState<{ request: TimeOffQueueItem; decision: Decision } | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);

  const mutation = useActionMutation<DecideVars, VacationRequest>(decide, {
    invalidate: (vars) => teamDecisionInvalidations(vars),
    successToast: decidedToast,
    staleCodes: STALE_CODES,
    // The queue no longer matches the server: read it again.
    onStaleError: () => void client.invalidateQueries({ queryKey: VACATIONS_TEAM_PREFIX }),
  });
  const pending = mutation.isPending;

  function open(request: TimeOffQueueItem, decision: Decision) {
    setNote("");
    setNoteError(null);
    setTarget({ request, decision });
  }

  function onOpenChange(next: boolean) {
    if (!next && !pending) setTarget(null);
  }

  async function submit() {
    if (!target) return;
    const trimmed = note.trim();
    if (target.decision === "rechazada" && !trimmed) {
      setNoteError("Escribe el motivo del rechazo.");
      return;
    }
    try {
      await mutation.mutateAsync({ request: target.request, decision: target.decision, ...(trimmed ? { note: trimmed } : {}) });
    } catch {
      // The error toast is shown by the mutation.
    } finally {
      setTarget(null);
    }
  }

  const copy = target ? DIALOG_COPY[target.decision] : DIALOG_COPY.aprobada;
  const rejecting = target?.decision === "rechazada";

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="text-base font-semibold text-foreground">
          Por decidir
        </h2>
        <p className="text-sm text-muted-foreground">
          Las solicitudes pendientes, de la más antigua a la más reciente, con su saldo y los choques que tienen.
        </p>
      </div>

      {queue.length === 0 ? (
        <EmptyState title="No hay solicitudes por decidir" description="Cuando alguien pida tiempo libre, aparecerá aquí." />
      ) : (
        <ul className="flex flex-col gap-3">
          {queue.map((request) => (
            <li key={request.id}>
              <QueueCard request={request} onDecide={open} />
            </li>
          ))}
        </ul>
      )}

      <FormDialog
        title={copy.title}
        description={
          target
            ? `${target.request.name} · ${requestSummary(target.request)}`
            : undefined
        }
        open={target !== null}
        onOpenChange={onOpenChange}
        onSubmit={submit}
        submitLabel={copy.submit}
        pending={pending}
        error={noteError}
      >
        <div className="flex flex-col gap-2">
          {target?.decision === "aprobada" && target.request.sendsToSecondLevel ? (
            <p className="text-sm text-muted-foreground">
              Esta solicitud es larga: al aprobarla pasa a segunda revisión y otra persona debe confirmarla.
            </p>
          ) : null}
          <Label htmlFor={noteId}>{rejecting ? "Motivo del rechazo" : "Nota (opcional)"}</Label>
          <Textarea
            id={noteId}
            value={note}
            maxLength={NOTE_MAX}
            required={rejecting}
            aria-invalid={noteError ? true : undefined}
            placeholder="La verá la persona que pidió los días."
            onChange={(event) => {
              setNote(event.target.value);
              if (noteError) setNoteError(null);
            }}
          />
        </div>
      </FormDialog>
    </section>
  );
}

function QueueCard({ request, onDecide }: { request: TimeOffQueueItem; onDecide(request: TimeOffQueueItem, decision: Decision): void }) {
  const duration = durationText(request);
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <p className="text-sm font-semibold text-foreground">{request.name}</p>
            <p className="text-xs text-muted-foreground">
              {[request.puesto, request.areas.join(", ")].filter(Boolean).join(" · ") || "Sin puesto"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {request.typeName ? <Badge variant="secondary">{request.typeName}</Badge> : null}
            <Badge variant={VACATION_STATUS_BADGE[request.status]}>{VACATION_STATUS_LABEL[request.status]}</Badge>
          </div>
        </div>

        <p className="text-sm text-foreground">
          {requestSummary(request)}
          {duration ? ` · ${duration}` : ""}
          {request.hasAttachment ? " · Con adjunto" : ""}
        </p>
        {request.comment ? <p className="text-sm text-muted-foreground">{request.comment}</p> : null}
        {request.balanceAfter !== null ? <p className="text-sm text-muted-foreground">{balanceAfterText(request.balanceAfter)}</p> : null}
        {request.level === 2 && request.firstDeciderName ? (
          <p className="text-sm text-muted-foreground">{`Aprobó primero ${request.firstDeciderName}. Falta la segunda aprobación.`}</p>
        ) : null}

        {request.conflicts.length > 0 ? (
          <ul aria-label={`Choques de la solicitud de ${request.name}`} className="flex flex-col gap-1">
            {request.conflicts.map((conflict, index) => (
              <li
                key={`${conflict.kind}:${index}`}
                className={
                  conflict.kind === "area" && conflict.overLimit
                    ? "flex items-start gap-2 text-sm text-destructive"
                    : "flex items-start gap-2 text-sm text-foreground"
                }
              >
                <TriangleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>{conflictText(conflict)}</span>
              </li>
            ))}
          </ul>
        ) : null}

        {request.canDecide ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {request.sendsToSecondLevel ? <span className="text-xs text-muted-foreground">Pasará a segunda revisión</span> : null}
            <Button size="sm" variant="outline" aria-label={`Aprobar solicitud de ${request.name}`} onClick={() => onDecide(request, "aprobada")}>
              Aprobar
            </Button>
            <Button size="sm" variant="ghost" aria-label={`Rechazar solicitud de ${request.name}`} onClick={() => onDecide(request, "rechazada")}>
              Rechazar
            </Button>
          </div>
        ) : (
          <p className="text-right text-xs text-muted-foreground">
            {request.level === 2 ? "Otra persona debe dar la segunda aprobación." : "Otra persona debe decidir esta solicitud."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
