"use client";

import { useId } from "react";
import { CalendarCheck, CheckCircle2, Clock, TimerOff } from "lucide-react";

import { EmptyState } from "@/components/shell/EmptyState";
import { PersonCell, ProjectCell, ProjectTable, type ProjectTableColumn } from "@/components/proyectos/ProjectTable";
import { KpiRow } from "@/components/v2/layout/KpiRow";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { Switch } from "@/components/ui/shadcn/switch";
import { ProgressBar } from "@/components/widgets/ProgressBar";
import type { TableRowAction } from "@/components/widgets/table-rows";
import { formatShortDate } from "@/lib/proyectos-v2/prospectos";
import type { TerminadoRow, TerminadosKpis } from "@/lib/types/proyectos-v2";

/**
 * The Terminados section's body (#1209, plan P5): the KPI row (Terminados,
 * Este año, A tiempo, Con retraso), the filters and the list of closed
 * projects. The list is the same `ProjectTable` as En proceso. "Reabrir"
 * lives in each row's ⋯ menu and "Cargar más" asks for the next cursor page.
 */
export type TerminadosWidgetProps = {
  rows: TerminadoRow[];
  kpis: TerminadosKpis;
  /** Current search text (the page debounces what it commits). */
  query: string;
  onQueryChange(q: string): void;
  /** The responsable filter: id, or null for everyone. */
  responsable: string | null;
  responsables: { id: string; name: string }[];
  onResponsableChange(id: string | null): void;
  incluirCancelados: boolean;
  onIncluirCanceladosChange(value: boolean): void;
  /** Without it a row has no ⋯ menu (the viewer cannot reopen). */
  onReabrir?(row: TerminadoRow): void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore(): void;
};

export const TERMINADOS_SEARCH_LABEL = "Buscar proyecto terminado";
export const TERMINADOS_RESPONSABLE_LABEL = "Responsable";
export const TERMINADOS_ALL_RESPONSABLES = "Todos los responsables";
export const TERMINADOS_INCLUIR_CANCELADOS_LABEL = "Incluir cancelados";
export const TERMINADOS_REABRIR_LABEL = "Reabrir";
export const TERMINADOS_EMPTY_TITLE = "Aún no hay proyectos terminados";
export const TERMINADOS_EMPTY_DESCRIPTION = "Los proyectos que marques como terminados aparecen aquí.";
export const TERMINADOS_ON_TIME = "A tiempo";
export const TERMINADOS_LATE = "Con retraso";
export const TERMINADOS_CANCELLED = "Cancelado";

const ALL = "__todos__";

/** The delivery cell text of a row. */
export function entregaLabel(row: Pick<TerminadoRow, "status" | "deliveredOnTime">): string {
  if (row.status === "cancelado") return TERMINADOS_CANCELLED;
  if (row.deliveredOnTime === true) return TERMINADOS_ON_TIME;
  if (row.deliveredOnTime === false) return TERMINADOS_LATE;
  return "";
}

export const TERMINADOS_TABLE_LABEL = "Proyectos terminados";
export const TERMINADOS_LOAD_MORE = "Cargar más";

const COLUMNS: ProjectTableColumn<TerminadoRow>[] = [
  {
    key: "project",
    header: "Proyecto",
    className: "min-w-56",
    cell: (row) => <ProjectCell id={row.id} name={row.name} client={row.clientName} coverUrl={row.coverUrl} />,
  },
  {
    key: "progress",
    header: "Avance final",
    className: "min-w-40",
    cell: (row) =>
      row.finalProgressPct === null ? (
        <span className="text-muted-foreground">—</span>
      ) : (
        <ProgressBar value={row.finalProgressPct} label={`Avance final de ${row.name}`} />
      ),
  },
  {
    key: "manager",
    header: "Responsable",
    cell: (row) => <PersonCell person={row.managerId && row.managerName ? { id: row.managerId, name: row.managerName } : null} />,
  },
  {
    key: "closedAt",
    header: "Cerrado",
    cell: (row) => <span className="font-mono text-xs">{formatShortDate(row.closedAt)}</span>,
  },
  {
    key: "entrega",
    header: "Entrega",
    cell: (row) => {
      const label = entregaLabel(row);
      if (!label && !row.endDate) return <span className="text-muted-foreground">—</span>;
      return (
        <span className="flex flex-wrap items-center gap-2">
          {row.endDate ? <span className="font-mono text-xs">{formatShortDate(row.endDate)}</span> : null}
          {label ? <Badge variant="outline">{label}</Badge> : null}
        </span>
      );
    },
  },
];

export function TerminadosWidget(props: TerminadosWidgetProps) {
  const searchId = useId();
  const switchId = useId();
  const responsableItems = [
    { value: ALL, label: TERMINADOS_ALL_RESPONSABLES },
    ...props.responsables.map((r) => ({ value: r.id, label: r.name })),
  ];

  const { onReabrir } = props;
  const rowActions = onReabrir
    ? (row: TerminadoRow): TableRowAction[] => [{ id: "reabrir", label: TERMINADOS_REABRIR_LABEL, onSelect: () => onReabrir(row) }]
    : undefined;

  return (
    <section data-slot="terminados" className="flex min-w-0 flex-col gap-4">
      <KpiRow
        spacing="widget"
        tiles={[
          { id: "total", size: "lg", label: "Terminados", value: props.kpis.total, icon: CheckCircle2 },
          { id: "este-anio", size: "lg", label: "Este año", value: props.kpis.thisYear, icon: CalendarCheck },
          { id: "a-tiempo", size: "lg", label: TERMINADOS_ON_TIME, value: props.kpis.onTime, icon: Clock, tone: "ok" },
          { id: "con-retraso", size: "lg", label: TERMINADOS_LATE, value: props.kpis.late, icon: TimerOff, tone: props.kpis.late > 0 ? "warn" : "default" },
        ]}
      />
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <label htmlFor={searchId} className="sr-only">
            {TERMINADOS_SEARCH_LABEL}
          </label>
          <Input
            id={searchId}
            type="search"
            placeholder="Buscar proyecto"
            value={props.query}
            onChange={(event) => props.onQueryChange(event.target.value)}
          />
        </div>
        <Select
          items={responsableItems}
          value={props.responsable ?? ALL}
          onValueChange={(next) => props.onResponsableChange(next && next !== ALL ? (next as string) : null)}
        >
          <SelectTrigger aria-label={TERMINADOS_RESPONSABLE_LABEL} className="w-full sm:w-56">
            <SelectValue placeholder={TERMINADOS_ALL_RESPONSABLES} />
          </SelectTrigger>
          <SelectContent>
            {responsableItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2">
          <Switch
            id={switchId}
            checked={props.incluirCancelados}
            onCheckedChange={(value) => props.onIncluirCanceladosChange(Boolean(value))}
          />
          <label htmlFor={switchId} className="cursor-pointer text-[12.5px] whitespace-nowrap text-foreground">
            {TERMINADOS_INCLUIR_CANCELADOS_LABEL}
          </label>
        </div>
      </div>
      {props.rows.length === 0 ? (
        <EmptyState title={TERMINADOS_EMPTY_TITLE} description={TERMINADOS_EMPTY_DESCRIPTION} />
      ) : (
        <ProjectTable<TerminadoRow>
          label={TERMINADOS_TABLE_LABEL}
          columns={COLUMNS}
          rows={props.rows}
          getRowId={(row) => row.id}
          getRowLabel={(row) => row.name}
          rowActions={rowActions}
        />
      )}
      {props.hasMore ? (
        <div className="flex justify-center">
          <Button type="button" variant="outline" size="sm" disabled={props.loadingMore} onClick={props.onLoadMore}>
            {props.loadingMore ? "Cargando…" : TERMINADOS_LOAD_MORE}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
