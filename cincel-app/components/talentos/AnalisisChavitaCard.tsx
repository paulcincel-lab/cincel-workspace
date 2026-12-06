"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { Building2, Info, MessageSquareQuote, Sparkles, Star, Timer } from "lucide-react";

import { Button } from "@/components/ui/shadcn/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/shadcn/popover";
import { InfoCard, type InfoCardRow } from "@/components/widgets/InfoCard";
import { formatWorkspaceDate } from "@/lib/dates/zoned-formatters";
import { formatEntregaVsPlan } from "@/lib/personas-v2/analisis";
import { personaAnalisisOptions } from "@/lib/query/options/talentos-v2";
import { PROJECT_KIND_LABEL } from "@/lib/types/proyectos-v2";
import type { PersonaAnalisis } from "@/lib/types/talentos-v2";

/**
 * Análisis de Chavita (#1285, D14): the one-line summary and the metrics
 * Chavita computes every night. Rows without data are hidden, and the card
 * renders nothing when there is nothing to show. The info button explains how
 * each number is computed.
 */
export type AnalisisChavitaCardProps = {
  analisis: PersonaAnalisis;
  className?: string;
};

/** The card of a profile: reads `qk.personas.analisis(id)` (prefetched by the page) and hides itself without access or data. */
export function AnalisisChavitaSection({ staffId, className }: { staffId: string; className?: string }) {
  const { data } = useSuspenseQuery(personaAnalisisOptions(staffId));
  return data ? <AnalisisChavitaCard analisis={data} className={className} /> : null;
}

const RATING_FORMAT = new Intl.NumberFormat("es-MX", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function AnalisisChavitaCard({ analisis, className }: AnalisisChavitaCardProps) {
  const { summary, destacaEn, entregaVsPlanDays, calificacionClientes, mejoresComentarios, computedAt } = analisis;

  const rows: InfoCardRow[] = [];
  if (destacaEn) rows.push({ icon: Building2, term: "Destaca en", value: PROJECT_KIND_LABEL[destacaEn] });
  if (entregaVsPlanDays !== null) rows.push({ icon: Timer, term: "Entrega vs plan", value: formatEntregaVsPlan(entregaVsPlanDays) });
  if (calificacionClientes) {
    const projects = calificacionClientes.count === 1 ? "1 proyecto" : `${calificacionClientes.count} proyectos`;
    rows.push({ icon: Star, term: "Calificación de clientes", value: `${RATING_FORMAT.format(calificacionClientes.average)} de 5 · ${projects}` });
  }
  if (mejoresComentarios.length > 0) {
    rows.push({
      icon: MessageSquareQuote,
      term: "Mejores comentarios",
      value: (
        <ul className="flex flex-col gap-1">
          {mejoresComentarios.map((comment) => (
            <li key={comment}>“{comment}”</li>
          ))}
        </ul>
      ),
    });
  }

  if (rows.length === 0 && !summary) return null;

  const updated = computedAt ? formatWorkspaceDate(computedAt, { day: "numeric", month: "short", year: "numeric" }) : null;

  return (
    <InfoCard
      title="Análisis de Chavita"
      icon={Sparkles}
      className={className}
      action={<AnalisisInfoButton />}
      header={
        summary || updated ? (
          <div className="flex flex-col gap-1">
            {summary ? <p className="text-sm text-foreground">{summary}</p> : null}
            {updated ? <p className="text-xs text-muted-foreground">Actualizado el {updated}</p> : null}
          </div>
        ) : undefined
      }
      rows={rows}
    />
  );
}

function AnalisisInfoButton() {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="icon" aria-label="Cómo se calcula el análisis" />}>
        <Info aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] p-4 text-sm">
        <p className="font-medium">Cómo se calcula</p>
        <p className="mt-1 text-muted-foreground">Chavita recalcula estos datos cada noche con lo que ya hay en la app. Una fila sin datos no se muestra.</p>
        <dl className="mt-3 flex flex-col gap-2">
          <div>
            <dt className="font-medium">Destaca en</dt>
            <dd className="text-muted-foreground">El tipo de proyecto donde sus tareas cierran antes que el promedio del equipo, con al menos 3 tareas del último año.</dd>
          </div>
          <div>
            <dt className="font-medium">Entrega vs plan</dt>
            <dd className="text-muted-foreground">Promedio de días entre la fecha compromiso y el cierre de sus tareas del último año.</dd>
          </div>
          <div>
            <dt className="font-medium">Calificación de clientes</dt>
            <dd className="text-muted-foreground">Promedio de la calificación que Administración registra al cerrar cada proyecto donde participó.</dd>
          </div>
          <div>
            <dt className="font-medium">Mejores comentarios</dt>
            <dd className="text-muted-foreground">Comentarios de sus evaluaciones, empezando por las de mayor calificación.</dd>
          </div>
        </dl>
      </PopoverContent>
    </Popover>
  );
}
