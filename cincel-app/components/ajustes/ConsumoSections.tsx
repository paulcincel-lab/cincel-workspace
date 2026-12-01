"use client";

import { keepPreviousData, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Suspense, useId, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";

import { useConsumoFilters } from "@/components/ajustes/use-consumo-filters";
import { ErrorState } from "@/components/shell/ErrorState";
import { LoadingSkeleton } from "@/components/shell/LoadingSkeleton";
import { DataTable } from "@/components/ui/DataTable";
import { Avatar, AvatarFallback } from "@/components/ui/shadcn/avatar";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button, buttonVariants } from "@/components/ui/shadcn/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/shadcn/card";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Progress } from "@/components/ui/shadcn/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/shadcn/sheet";
import { KpiTile } from "@/components/v2/layout/KpiRow";
import { DistributionWidget } from "@/components/widgets/DistributionWidget";
import { LineSeriesWidget } from "@/components/widgets/LineSeriesWidget";
import { USAGE_FEATURES, USAGE_FEATURE_LABEL, type UsageFeature } from "@/lib/metering/types";
import {
  CONSUMO_PERIODS,
  CONSUMO_PERIOD_LABEL,
  consumoFiltersToSearch,
  formatCostMxn,
  formatPct,
  formatTokens,
  initialsOf,
  type ConsumoFilters,
  type ConsumoPeriodKey,
  type ConsumoPersonRow,
} from "@/lib/metering/usage-report";
import { consumoPersonaOptions, consumoReportOptions } from "@/lib/query/options/consumo";

const ALL = "__todos__";
const CHART_VARS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"] as const;
const DAY_LABEL = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });
const dayText = (iso: string) => DAY_LABEL.format(new Date(`${iso}T00:00:00Z`)).replace(/\./g, "");

export const CONSUMO_EXPORT_LABEL = "Exportar CSV";
export const CONSUMO_EMPTY = "Sin consumo en este periodo.";
export const CONSUMO_COST_NOTE = "Estimación con los precios unitarios del servicio. La factura en Facturación es el monto real.";

function useReport() {
  const [filters] = useConsumoFilters();
  return useSuspenseQuery(consumoReportOptions(filters)).data;
}

/** `/api/consumo/export?…` of the filters. */
export function consumoExportHref(filters: ConsumoFilters): string {
  const search = consumoFiltersToSearch(filters);
  return `/api/consumo/export${search ? `?${search}` : ""}`;
}

// ── Filtros ─────────────────────────────────────────────────────────────────

function FilterField({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function FiltrosInner() {
  const [filters, setFilters] = useConsumoFilters();
  // Keeps the previous options while the next report arrives, so the controls do not blink.
  const { data } = useQuery({ ...consumoReportOptions(filters), placeholderData: keepPreviousData });
  const id = useId();
  const people = data?.options.people ?? [];
  const models = data?.options.models ?? [];
  const periodItems = Object.fromEntries(CONSUMO_PERIODS.map((p) => [p, CONSUMO_PERIOD_LABEL[p]]));
  const personItems = { [ALL]: "Todas las personas", ...Object.fromEntries(people.map((p) => [p.id, p.name])) };
  const featureItems = { [ALL]: "Todas las funciones", ...Object.fromEntries(USAGE_FEATURES.map((f) => [f, USAGE_FEATURE_LABEL[f]])) };
  const modelItems = { [ALL]: "Todos los modelos", ...Object.fromEntries(models.map((m) => [m, m])) };

  return (
    <Card data-slot="consumo-filtros">
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <FilterField label="Periodo" id={`${id}-periodo`}>
            <Select
              items={periodItems}
              value={filters.periodo}
              onValueChange={(value) => {
                if (typeof value === "string") setFilters({ periodo: value as ConsumoPeriodKey, ...(value === "personalizado" ? { from: filters.from, to: filters.to } : {}) });
              }}
            >
              <SelectTrigger id={`${id}-periodo`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CONSUMO_PERIODS.map((p) => (
                  <SelectItem key={p} value={p}>
                    {CONSUMO_PERIOD_LABEL[p]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
          <FilterField label="Persona" id={`${id}-persona`}>
            <Select
              items={personItems}
              value={filters.staffId ?? ALL}
              onValueChange={(value) => {
                if (typeof value === "string") setFilters({ staffId: value === ALL ? null : value });
              }}
            >
              <SelectTrigger id={`${id}-persona`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas las personas</SelectItem>
                {people.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
          <FilterField label="Función" id={`${id}-funcion`}>
            <Select
              items={featureItems}
              value={filters.feature ?? ALL}
              onValueChange={(value) => {
                if (typeof value === "string") setFilters({ feature: value === ALL ? null : (value as UsageFeature) });
              }}
            >
              <SelectTrigger id={`${id}-funcion`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas las funciones</SelectItem>
                {USAGE_FEATURES.map((f) => (
                  <SelectItem key={f} value={f}>
                    {USAGE_FEATURE_LABEL[f]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
          <FilterField label="Modelo" id={`${id}-modelo`}>
            <Select
              items={modelItems}
              value={filters.model ?? ALL}
              onValueChange={(value) => {
                if (typeof value === "string") setFilters({ model: value === ALL ? null : value });
              }}
            >
              <SelectTrigger id={`${id}-modelo`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todos los modelos</SelectItem>
                {models.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3.5">
          {filters.periodo === "personalizado" ? (
            <div className="grid grid-cols-2 gap-3.5">
              <FilterField label="Desde" id={`${id}-desde`}>
                <Input
                  id={`${id}-desde`}
                  type="date"
                  value={filters.from}
                  max={filters.to}
                  onChange={(event) => event.target.value && setFilters({ from: event.target.value })}
                />
              </FilterField>
              <FilterField label="Hasta" id={`${id}-hasta`}>
                <Input
                  id={`${id}-hasta`}
                  type="date"
                  value={filters.to}
                  min={filters.from}
                  onChange={(event) => event.target.value && setFilters({ to: event.target.value })}
                />
              </FilterField>
            </div>
          ) : (
            <p className="font-mono text-xs text-muted-foreground tabular-nums">
              {dayText(filters.from)} – {dayText(filters.to)}
            </p>
          )}
          <a href={consumoExportHref(filters)} download className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Download aria-hidden="true" />
            {CONSUMO_EXPORT_LABEL}
          </a>
        </div>
      </CardContent>
    </Card>
  );
}

export function ConsumoFiltros() {
  return (
    <Suspense fallback={<LoadingSkeleton variant="cards" rows={1} />}>
      <FiltrosInner />
    </Suspense>
  );
}

// ── Indicadores ─────────────────────────────────────────────────────────────

const MONTH_LABEL = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" });
const monthText = (month: string) => MONTH_LABEL.format(new Date(`${month}-01T00:00:00Z`));

function IndicadoresInner() {
  const report = useReport();
  const { totals, limit, alerts } = report;
  const total = totals.inputTokens + totals.outputTokens;
  const workspaceAlert = alerts.find((a) => a.staffId === null);
  return (
    <div data-slot="consumo-indicadores" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <KpiTile
        size="lg"
        label="Tokens del periodo"
        value={formatTokens(total)}
        caption={`Entrada ${formatTokens(totals.inputTokens)} · Salida ${formatTokens(totals.outputTokens)}`}
      />
      <KpiTile size="lg" label="Costo estimado" value={formatCostMxn(totals.costMxn)} caption={CONSUMO_COST_NOTE} />
      <KpiTile size="lg" label="Personas activas" value={formatTokens(totals.activePeople)} caption="Con consumo en el periodo" />
      <div
        data-slot="consumo-limite"
        className="flex flex-col gap-2.5 rounded-lg border border-border bg-card px-5 py-[18px] shadow-sm"
      >
        <span className="text-[12.5px] font-medium text-muted-foreground">Límite mensual</span>
        {limit.limitTokens === null ? (
          <>
            <span className="text-[30px] leading-none font-semibold tracking-[-0.02em]">Sin límite</span>
            <span className="text-xs text-muted-foreground">
              {formatTokens(limit.usedTokens)} tokens en {monthText(limit.month)}
            </span>
          </>
        ) : (
          <>
            <span className="text-[30px] leading-none font-semibold tracking-[-0.02em] tabular-nums">
              {formatPct(limit.usedPct ?? 0)}
            </span>
            <Progress
              value={Math.min(100, limit.usedPct ?? 0)}
              aria-label={`Consumo de ${monthText(limit.month)} frente al límite mensual`}
            />
            <span className="text-xs text-muted-foreground">
              {formatTokens(limit.usedTokens)} de {formatTokens(limit.limitTokens)} tokens
            </span>
            {workspaceAlert ? (
              <Badge variant={workspaceAlert.usedPct >= 100 ? "destructive" : "warning"} className="self-start">
                Alerta del {workspaceAlert.thresholdPct} % alcanzada
              </Badge>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

export function ConsumoIndicadores() {
  return (
    <Suspense fallback={<LoadingSkeleton variant="kpis" />}>
      <IndicadoresInner />
    </Suspense>
  );
}

// ── Gráficas ────────────────────────────────────────────────────────────────

function GraficasInner() {
  const report = useReport();
  const points = report.days.map((d) => ({
    key: d.day,
    label: dayText(d.day),
    values: { entrada: d.inputTokens, salida: d.outputTokens },
  }));
  const segments = report.features.map((f, index) => ({
    key: f.feature,
    label: f.label,
    value: f.totalTokens,
    colorVar: CHART_VARS[index % CHART_VARS.length]!,
  }));
  return (
    <div data-slot="consumo-graficas" className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <LineSeriesWidget
        title="Tokens por día"
        points={points}
        series={[
          { key: "entrada", label: "Entrada", colorVar: "var(--chart-1)" },
          { key: "salida", label: "Salida", colorVar: "var(--chart-2)", dashed: true },
        ]}
        table={{
          columns: [
            { key: "label", label: "Día" },
            { key: "entrada", label: "Entrada", align: "right", mono: true },
            { key: "salida", label: "Salida", align: "right", mono: true },
          ],
          rows: points.map((p) => ({ label: p.label, ...p.values })),
        }}
        emptyText={CONSUMO_EMPTY}
      />
      <DistributionWidget title="Por función" segments={segments} totalLabel="Tokens" emptyText={CONSUMO_EMPTY} />
    </div>
  );
}

export function ConsumoGraficas() {
  return (
    <Suspense fallback={<LoadingSkeleton variant="cards" rows={2} />}>
      <GraficasInner />
    </Suspense>
  );
}

// ── Por persona ─────────────────────────────────────────────────────────────

function PersonaDetalle({ person, filters, onClose }: { person: ConsumoPersonRow | null; filters: ConsumoFilters; onClose(): void }) {
  const query = useQuery({ ...consumoPersonaOptions(person?.staffId ?? "", filters), enabled: person !== null });
  return (
    <Sheet open={person !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{person?.name ?? "Detalle"}</SheetTitle>
          <SheetDescription>
            Consumo diario del {dayText(filters.from)} al {dayText(filters.to)}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {query.isError ? (
            <ErrorState onRetry={() => void query.refetch()} />
          ) : query.isPending ? (
            <LoadingSkeleton variant="list" />
          ) : (
            <DataTable
              columns={DETAIL_COLUMNS}
              data={query.data.rows}
              getRowId={(row) => row.day}
              emptyMessage={CONSUMO_EMPTY}
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

type DetailRow = { day: string; inputTokens: number; outputTokens: number; costMxn: number };

const DETAIL_COLUMNS: ColumnDef<DetailRow, unknown>[] = [
  { id: "day", header: "Día", accessorFn: (r) => r.day, cell: ({ row }) => <span className="font-mono tabular-nums">{dayText(row.original.day)}</span> },
  { id: "in", header: "Entrada", accessorFn: (r) => r.inputTokens, cell: ({ row }) => <span className="tabular-nums">{formatTokens(row.original.inputTokens)}</span> },
  { id: "out", header: "Salida", accessorFn: (r) => r.outputTokens, cell: ({ row }) => <span className="tabular-nums">{formatTokens(row.original.outputTokens)}</span> },
  { id: "cost", header: "Costo", accessorFn: (r) => r.costMxn, cell: ({ row }) => <span className="tabular-nums">{formatCostMxn(row.original.costMxn)}</span> },
];

function PersonasInner() {
  const report = useReport();
  const [filters] = useConsumoFilters();
  const [selected, setSelected] = useState<string | null>(null);
  const columns = useMemo<ColumnDef<ConsumoPersonRow, unknown>[]>(
    () => [
      {
        id: "name",
        header: "Persona",
        accessorFn: (r) => r.name,
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar size="sm">
              <AvatarFallback>{initialsOf(row.original.name)}</AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{row.original.name}</span>
              {row.original.puesto ? <span className="truncate text-xs text-muted-foreground">{row.original.puesto}</span> : null}
            </div>
          </div>
        ),
      },
      { id: "in", header: "Tokens entrada", accessorFn: (r) => r.inputTokens, cell: ({ row }) => <span className="tabular-nums">{formatTokens(row.original.inputTokens)}</span> },
      { id: "out", header: "Tokens salida", accessorFn: (r) => r.outputTokens, cell: ({ row }) => <span className="tabular-nums">{formatTokens(row.original.outputTokens)}</span> },
      { id: "cost", header: "Costo", accessorFn: (r) => r.costMxn, cell: ({ row }) => <span className="tabular-nums">{formatCostMxn(row.original.costMxn)}</span> },
      { id: "pct", header: "% del total", accessorFn: (r) => r.pctOfTotal, cell: ({ row }) => <span className="tabular-nums">{formatPct(row.original.pctOfTotal)}</span> },
      {
        id: "limit",
        header: "Límite personal",
        accessorFn: (r) => r.personalLimitTokens ?? 0,
        cell: ({ row }) =>
          row.original.personalLimitTokens === null ? (
            <span className="text-muted-foreground">Sin límite</span>
          ) : (
            <span className="tabular-nums">
              {formatTokens(row.original.personalLimitTokens)}
              <span className="text-muted-foreground"> · {formatPct(row.original.personalUsedPct ?? 0)}</span>
            </span>
          ),
      },
      {
        id: "visible",
        header: "Visibilidad propia",
        accessorFn: (r) => (r.ownVisibility ? 1 : 0),
        cell: ({ row }) => <Badge variant={row.original.ownVisibility ? "success" : "outline"}>{row.original.ownVisibility ? "Sí" : "No"}</Badge>,
      },
      {
        id: "detail",
        header: () => <span className="sr-only">Detalle</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <Button type="button" variant="outline" size="sm" aria-label={`Ver detalle de ${row.original.name}`} onClick={() => setSelected(row.original.staffId)}>
            Ver detalle
          </Button>
        ),
      },
    ],
    [],
  );
  const person = report.people.find((p) => p.staffId === selected) ?? null;
  return (
    <Card data-slot="consumo-personas">
      <CardHeader>
        <CardTitle>Por persona</CardTitle>
      </CardHeader>
      <CardContent>
        <DataTable<ConsumoPersonRow>
          columns={columns}
          data={report.people}
          getRowId={(row) => row.staffId}
          getRowLabel={(row) => row.name}
          emptyMessage={CONSUMO_EMPTY}
          defaultSorting={[{ id: "in", desc: true }]}
        />
      </CardContent>
      <PersonaDetalle person={person} filters={filters} onClose={() => setSelected(null)} />
    </Card>
  );
}

export function ConsumoPersonas() {
  return (
    <Suspense fallback={<LoadingSkeleton variant="table" />}>
      <PersonasInner />
    </Suspense>
  );
}
