import Link from "next/link";
import { CalendarDays, Plane } from "lucide-react";

import { Badge } from "@/components/ui/shadcn/badge";
import { buttonVariants } from "@/components/ui/shadcn/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/shadcn/card";
import { ProgressRing } from "@/components/widgets/ProgressRing";
import { availablePercent, daysLabel, formatAbsenceRange, formatDays } from "@/lib/personas-v2/perfil-format";
import type { PersonaVacaciones } from "@/lib/types/talentos-v2";
import { cn } from "@/lib/utils";

/**
 * Vacaciones (#1282, slide 12, D18): the period chip, a ring with the available
 * days, the totals (total, used, available) and "Próxima ausencia". Numbers come
 * from the person's ledger. The links go to the person's own page ("Mis
 * vacaciones") and, for who decides requests, to the approval queue.
 */
export type VacacionesCardProps = {
  vacaciones: PersonaVacaciones;
  /** Shows "Mis vacaciones": the profile is the viewer's own. */
  showMine?: boolean;
  /** Shows "Solicitudes del equipo": the viewer decides vacation requests. */
  showQueue?: boolean;
  className?: string;
};

export const MIS_VACACIONES_HREF = "/biblioteca/vacaciones";
export const SOLICITUDES_EQUIPO_HREF = "/biblioteca/vacaciones/equipo";

export function VacacionesCard({ vacaciones, showMine = false, showQueue = false, className }: VacacionesCardProps) {
  const { periodLabel, totalDays, usedDays, availableDays, next } = vacaciones;
  const percent = availablePercent(availableDays, totalDays);
  const ringLabel = `${formatDays(availableDays)} de ${formatDays(totalDays)} días disponibles`;

  return (
    <Card data-slot="vacaciones-card" className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Plane aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          Vacaciones
        </CardTitle>
        <CardAction>
          <Badge variant="outline">Periodo {periodLabel}</Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <ProgressRing percent={percent} size={104} stroke={10} color="var(--primary)" label={ringLabel} className="shrink-0">
            <span className="flex flex-col items-center leading-tight">
              <span className="text-2xl font-semibold tabular-nums">{formatDays(availableDays)}</span>
              <span className="text-xs text-muted-foreground">días disponibles</span>
            </span>
          </ProgressRing>
          <dl className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="font-semibold">{daysLabel(totalDays)} totales</dt>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted-foreground">Usados</dt>
              <dd className="tabular-nums">{daysLabel(usedDays)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted-foreground">Disponibles</dt>
              <dd className="tabular-nums">{daysLabel(availableDays)}</dd>
            </div>
          </dl>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
          <span className="flex items-center gap-2 font-medium">
            <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            Próxima ausencia
          </span>
          {next ? (
            <span data-slot="next-absence">
              {formatAbsenceRange(next.startOn, next.endOn)} <span className="text-muted-foreground">({daysLabel(next.days)})</span>
            </span>
          ) : (
            <span className="text-muted-foreground">Sin ausencias programadas</span>
          )}
        </div>

        {showMine || showQueue ? (
          <div className="flex flex-wrap gap-2">
            {showMine ? (
              <Link href={MIS_VACACIONES_HREF} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                Mis vacaciones
              </Link>
            ) : null}
            {showQueue ? (
              <Link href={SOLICITUDES_EQUIPO_HREF} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                Solicitudes del equipo
              </Link>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
