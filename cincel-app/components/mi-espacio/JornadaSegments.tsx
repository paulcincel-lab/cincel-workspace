"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { WorkLocationDialog } from "@/components/shell/WorkLocationDialog";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/shadcn/card";
import { IMPLEMENTED } from "@/lib/actions/time-tracking-actions.flags";
import { correctSegmentAction } from "@/lib/actions/time-tracking-actions";
import { formatDayMonthYear } from "@/lib/time-tracking/horario-copy";
import { addDays, localDate } from "@/lib/time-tracking/local-time";
import { locationLabel, segmentChoice } from "@/lib/time-tracking/work-location";
import { useActionMutation } from "@/lib/query/mutation";
import { meTodayOptions } from "@/lib/query/options/me";
import { mySegmentsOptions, workLocationPickerOptions } from "@/lib/query/options/work-location";
import { qk } from "@/lib/query/keys";
import type { LocationVerification, SegmentView, WorkLocationChoice, WorkSegmentSource } from "@/lib/types/work-location";

/**
 * "Tu jornada por ubicación" in Mi espacio (#1193): the signed-in person's own
 * segments of a day, with where, when, how it started and the browser check
 * result, and "Corregir" to fix a place (recorded in the entry's history).
 * Shown while Control de horario applies to the person. Own rows only: the
 * query never takes a staff id.
 */

const SOURCE_LABEL: Record<WorkSegmentSource, string> = {
  sidebar: "Reloj",
  login: "Al iniciar sesión",
  assistant: "Chavita",
  auto_close: "Cierre automático",
};

const VERIFICATION_LABEL: Record<Exclude<LocationVerification, "sin_verificar">, string> = {
  dentro: "En el sitio",
  fuera: "Fuera del sitio",
};

const TIME_FORMAT = new Intl.DateTimeFormat("es-MX", {
  hour: "numeric",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "America/Mexico_City",
});

function time(iso: string): string {
  return TIME_FORMAT.format(new Date(iso));
}

function placeOf(segment: SegmentView): string {
  const detail = segment.projectName ?? segment.siteName;
  const label = locationLabel(segment);
  return detail ? `${label} · ${detail}` : label;
}

export function JornadaSegments() {
  const enabled = IMPLEMENTED.fetchMySegmentsAction === true && IMPLEMENTED.correctSegmentAction === true;
  const today = useQuery({ ...meTodayOptions(), enabled });
  const tracking = enabled && today.data?.enabled === true;
  const [date, setDate] = useState(() => localDate(new Date()));
  const [editing, setEditing] = useState<SegmentView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const segments = useQuery({ ...mySegmentsOptions(date), enabled: tracking });
  const picker = useQuery({ ...workLocationPickerOptions(), enabled: tracking && editing !== null });
  const correct = useActionMutation<{ segmentId: string; location: WorkLocationChoice }, SegmentView>(
    (vars) => correctSegmentAction(vars),
    { invalidate: [qk.horario.all], onFormError: (text) => setError(text) },
  );

  if (!tracking) return null;
  const todayDate = localDate(new Date());
  const entries = segments.data?.entries ?? [];
  const rows = entries.flatMap((entry) => entry.segments);

  return (
    <Card size="sm" role="region" aria-label="Tu jornada por ubicación">
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle>Tu jornada por ubicación</CardTitle>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Día anterior" onClick={() => setDate(addDays(date, -1))}>
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span className="min-w-28 text-center text-sm tabular-nums">{formatDayMonthYear(date)}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Día siguiente"
            disabled={date >= todayDate}
            onClick={() => setDate(addDays(date, 1))}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {segments.isPending ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin ubicaciones registradas este día.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {rows.map((segment) => (
              <li key={segment.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <span className="font-mono tabular-nums">
                  {time(segment.startedAt)} – {segment.endedAt ? time(segment.endedAt) : "en curso"}
                </span>
                <span className="font-medium">{placeOf(segment)}</span>
                {segment.verification !== "sin_verificar" ? (
                  <Badge variant={segment.verification === "dentro" ? "success" : "warning"}>
                    {VERIFICATION_LABEL[segment.verification]}
                  </Badge>
                ) : null}
                <span className="text-xs text-muted-foreground">{SOURCE_LABEL[segment.source]}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto"
                  onClick={() => {
                    setError(null);
                    setEditing(segment);
                  }}
                >
                  Corregir
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <WorkLocationDialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title="Corregir ubicación"
        description="Cambia dónde estuviste en este periodo. El cambio queda en el historial."
        confirmLabel="Guardar"
        data={picker.data}
        start={editing ? segmentChoice(editing) : null}
        pending={correct.isPending}
        error={error}
        onConfirm={async (location) => {
          if (!editing) return;
          setError(null);
          try {
            await correct.mutateAsync({ segmentId: editing.id, location });
            setEditing(null);
          } catch {
            // The error copy is already in the dialog (`onFormError`).
          }
        }}
      />
    </Card>
  );
}
