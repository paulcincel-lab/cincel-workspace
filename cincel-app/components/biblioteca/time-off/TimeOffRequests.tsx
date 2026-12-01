"use client";

import { ClipboardList, Paperclip } from "lucide-react";
import { useState } from "react";

import { formatRange, VACATION_STATUS_LABEL } from "@/components/biblioteca/vacation-format";
import { FormDialog } from "@/components/patterns/FormDialog";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { RecordTable } from "@/components/widgets/RecordTable";
import { WidgetCard } from "@/components/widgets/WidgetCard";
import { cancelVacationRequestAction } from "@/lib/actions/vacations-actions";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { VACATIONS_ABSENCES_PREFIX } from "@/lib/query/options/biblioteca";
import type { VacationStatus } from "@/lib/types/redesign";
import { canCancelTimeOff, durationLabel, formatDays, type MyTimeOff, type TimeOffRequest } from "@/lib/vacations/time-off";

export type TimeOffRequestsProps = Pick<MyTimeOff, "staffId" | "requests" | "today">;

/** Plain shadcn `Badge` variants per status. */
const STATUS_BADGE: Record<VacationStatus, "success" | "warning" | "destructive" | "ghost" | "outline"> = {
  aprobada: "success",
  pendiente: "warning",
  en_segunda_revision: "outline",
  rechazada: "destructive",
  cancelada: "ghost",
};

/**
 * "Mis solicitudes": the year's requests with their type, duration, days and
 * status badge, and Cancelar. Cancelling asks for confirmation; cancelling an
 * approved request that has not started returns its days. The row is marked at
 * once and "Mi tiempo libre", the team strip and the deciders' queue refetch.
 */
export function TimeOffRequests({ staffId, requests, today }: TimeOffRequestsProps) {
  const [target, setTarget] = useState<TimeOffRequest | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cancel = useActionMutation(cancelVacationRequestAction, {
    setData: (client, _done, id: string) =>
      client.setQueryData<MyTimeOff>(qk.vacations.balance(staffId), (current) =>
        current
          ? { ...current, requests: current.requests.map((r) => (r.id === id ? { ...r, status: "cancelada" as const } : r)) }
          : current,
      ),
    invalidate: [qk.vacations.balance(staffId), qk.me.vacations(), VACATIONS_ABSENCES_PREFIX, qk.vacations.pending()],
    successToast: "Solicitud cancelada",
    onFormError: setError,
  });

  const byId = new Map(requests.map((request) => [request.id, request]));

  function close(next: boolean) {
    if (next) return;
    setTarget(null);
    setError(null);
  }

  async function confirmCancel() {
    if (!target) return;
    setError(null);
    try {
      await cancel.mutateAsync(target.id);
    } catch {
      // The error shows in the dialog (onFormError).
      return;
    }
    setTarget(null);
  }

  return (
    <WidgetCard title="Mis solicitudes" icon={ClipboardList}>
      <RecordTable
        data={{
          columns: [
            { key: "fechas", label: "Fechas" },
            { key: "tipo", label: "Tipo" },
            { key: "duracion", label: "Duración", hideOn: ["esencial"] },
            { key: "dias", label: "Días", align: "right", mono: true },
            { key: "comentario", label: "Comentario", hideOn: ["esencial"] },
            { key: "estado", label: "Estado" },
            { key: "acciones", label: "Acciones" },
          ],
          rows: requests.map((request) => ({
            id: request.id,
            fechas: formatRange(request.from, request.to),
            tipo: request.typeName,
            duracion: durationLabel(request),
            dias: request.days,
            comentario: request.comment,
            estado: VACATION_STATUS_LABEL[request.status],
            acciones: "",
          })),
        }}
        emptyState={{ title: "Aún no tienes solicitudes", description: "Tus solicitudes de este año aparecen aquí." }}
        renderCell={(columnKey, row) => {
          const request = typeof row.id === "string" ? byId.get(row.id) : undefined;
          if (!request) return undefined;
          if (columnKey === "tipo") {
            return (
              <span className="inline-flex items-center gap-1.5">
                {request.typeName}
                {request.hasAttachment ? <Paperclip aria-label="Con adjunto" className="size-3.5 text-muted-foreground" /> : null}
              </span>
            );
          }
          if (columnKey === "dias") return formatDays(request.days);
          if (columnKey === "estado") {
            return <Badge variant={STATUS_BADGE[request.status]}>{VACATION_STATUS_LABEL[request.status]}</Badge>;
          }
          if (columnKey === "acciones") {
            if (!canCancelTimeOff(request, today)) return "—";
            return (
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`Cancelar la solicitud del ${formatRange(request.from, request.to)}`}
                onClick={() => {
                  setError(null);
                  setTarget(request);
                }}
              >
                Cancelar
              </Button>
            );
          }
          return undefined;
        }}
      />
      <FormDialog
        title="¿Cancelar esta solicitud?"
        description={target ? `${target.typeName} · ${formatRange(target.from, target.to)}` : undefined}
        open={target !== null}
        onOpenChange={close}
        onSubmit={confirmCancel}
        submitLabel="Cancelar solicitud"
        pending={cancel.isPending}
        error={error}
      >
        <p className="text-sm text-muted-foreground">
          {target?.status === "aprobada"
            ? `Ya estaba aprobada: ${formatDays(target.days)} vuelven a tu saldo.`
            : "La solicitud deja de esperar una decisión."}
        </p>
      </FormDialog>
    </WidgetCard>
  );
}
