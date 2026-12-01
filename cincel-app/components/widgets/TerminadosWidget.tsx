"use client";

import { useId } from "react";
import Link from "next/link";

import { KpiRow } from "@/components/v2/layout/KpiRow";
import { Input } from "@/components/ui/shadcn/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { Switch } from "@/components/ui/shadcn/switch";
import { ProjectThumb } from "@/components/widgets/ProjectThumb";
import { RecordTable } from "@/components/widgets/RecordTable";
import type { TableRowAction } from "@/components/widgets/table-rows";
import type { TerminadoRow, TerminadosKpis } from "@/lib/types/proyectos-v2";
import type { RecordColumn } from "@/lib/types/widgets";

/**
 * The Terminados section's body (#1209, plan P5): the KPI row (Terminados,
 * Este año, A tiempo, Con retraso), the filters and the list of closed
 * projects. The list is `RecordTable`, so the Estilo picks its markup (Visual
 * rows in a card, Esencial plain list, Analítico dense table) with no
 * per-style code here. "Reabrir" lives in each row's ⋯ menu and "Cargar más"
 * asks for the next cursor page.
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

const COLUMNS: RecordColumn[] = [
  { key: "name", label: "Proyecto", fill: true, minWidth: 220 },
  { key: "responsable", label: "Responsable", width: 160 },
  { key: "closedAt", label: "Cerrado", format: "date", width: 120 },
  { key: "progress", label: "Avance final", format: "percent", align: "right", mono: true, width: 120 },
  { key: "entrega", label: "Entrega", width: 130 },
];

function toRecord(row: TerminadoRow): Record<string, unknown> {
  return {
    id: row.id,
    name: row.name,
    clientName: row.clientName,
    coverUrl: row.coverUrl,
    responsable: row.managerName,
    closedAt: row.closedAt,
    progress: row.finalProgressPct,
    entrega: entregaLabel(row),
  };
}

export function TerminadosWidget(props: TerminadosWidgetProps) {
  const searchId = useId();
  const switchId = useId();
  const byId = new Map(props.rows.map((row) => [row.id, row]));
  const data = { tableId: "proyectos-terminados", columns: COLUMNS, rows: props.rows.map(toRecord) };
  const responsableItems = [
    { value: ALL, label: TERMINADOS_ALL_RESPONSABLES },
    ...props.responsables.map((r) => ({ value: r.id, label: r.name })),
  ];

  const rowActions = props.onReabrir
    ? (record: Record<string, unknown>): TableRowAction[] => {
        const row = byId.get(String(record.id));
        if (!row) return [];
        return [{ id: "reabrir", label: TERMINADOS_REABRIR_LABEL, onSelect: () => props.onReabrir?.(row) }];
      }
    : undefined;

  return (
    <section data-slot="terminados" className="flex min-w-0 flex-col gap-4">
      <KpiRow
        spacing="widget"
        tiles={[
          { id: "total", label: "Terminados", value: props.kpis.total },
          { id: "este-anio", label: "Este año", value: props.kpis.thisYear },
          { id: "a-tiempo", label: TERMINADOS_ON_TIME, value: props.kpis.onTime, tone: "ok" },
          { id: "con-retraso", label: TERMINADOS_LATE, value: props.kpis.late, tone: props.kpis.late > 0 ? "warn" : "default" },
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
      <RecordTable
        data={data}
        emptyState={{ title: TERMINADOS_EMPTY_TITLE, description: TERMINADOS_EMPTY_DESCRIPTION }}
        renderCell={(key, record) => {
          if (key !== "name") return undefined;
          const name = String(record.name);
          return (
            <span className="flex min-w-0 items-center gap-3">
              <ProjectThumb name={name} src={(record.coverUrl as string | null) ?? null} />
              <span className="flex min-w-0 flex-col">
                <Link href={`/proyectos/${String(record.id)}`} className="truncate font-medium text-foreground hover:underline">
                  {name}
                </Link>
                {record.clientName ? (
                  <span className="truncate text-[12.5px] text-muted-foreground">{String(record.clientName)}</span>
                ) : null}
              </span>
            </span>
          );
        }}
        rowMenu={rowActions ? { rowActions, getRowLabel: (record) => String(record.name) } : undefined}
        hasMore={props.hasMore}
        loadingMore={props.loadingMore}
        onEndReached={props.onLoadMore}
      />
    </section>
  );
}
