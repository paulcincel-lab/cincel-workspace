"use client";

import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import { PersonasTabs } from "@/components/personas/PersonasTabs";
import { EmptyState } from "@/components/shell/EmptyState";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button, buttonVariants } from "@/components/ui/shadcn/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/shadcn/card";
import type { ChartConfig } from "@/components/ui/shadcn/chart";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/shadcn/sheet";
import { Skeleton } from "@/components/ui/shadcn/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { LazyLocationHoursChart } from "@/components/widgets/charts/lazy-location";
import { KpiStrip, type KpiStripItem } from "@/components/widgets/KpiStrip";
import { PageHeader } from "@/components/widgets/PageHeader";
import { replaceSearchParams } from "@/lib/personas/url-state";
import {
  locationPersonDayOptions,
  locationReportFilterOptions,
  locationReportOptions,
} from "@/lib/query/options/ubicaciones";
import { personasCountsOptions } from "@/lib/query/options/personas";
import { formatDayMonth, formatDayMonthYear, formatHours } from "@/lib/time-tracking/horario-copy";
import { localDate, localHourMinute } from "@/lib/time-tracking/local-time";
import {
  AREA_FILTER_PARAM,
  PERIODO_PARAM,
  PERSONA_FILTER_PARAM,
  REPORT_PERIODS,
  UBICACION_PARAM,
  locationExportHref,
  parseLocationFilters,
  toReportFilters,
} from "@/lib/time-tracking/location-report-filters";
import {
  REPORT_LOCATION_KINDS,
  REPORT_LOCATION_LABEL,
  datesInRange,
  percentOf,
  totalOf,
  type ReportLocationKind,
} from "@/lib/time-tracking/location-report";
import type { LocationHours, LocationVerification, WorkSegmentSource } from "@/lib/types/work-location";

/** Select value for "Todos" (Select items can't carry null). */
const ALL = "__todos__";

/** One fixed color per location, from the theme's chart tokens. */
const KIND_COLOR: Record<ReportLocationKind, string> = {
  oficina: "var(--chart-1)",
  home_office: "var(--chart-2)",
  obra: "var(--chart-3)",
  otro: "var(--chart-4)",
  sin_ubicacion: "var(--muted-foreground)",
};

const KIND_BG: Record<ReportLocationKind, string> = {
  oficina: "bg-chart-1",
  home_office: "bg-chart-2",
  obra: "bg-chart-3",
  otro: "bg-chart-4",
  sin_ubicacion: "bg-muted-foreground",
};

const CHART_CONFIG: ChartConfig = Object.fromEntries(
  REPORT_LOCATION_KINDS.map((kind) => [kind, { label: REPORT_LOCATION_LABEL[kind], color: KIND_COLOR[kind] }]),
);

const SOURCE_LABEL: Record<WorkSegmentSource, string> = {
  sidebar: "Barra lateral",
  login: "Inicio de sesión",
  assistant: "Chavita",
  auto_close: "Cierre automático",
};

const VERIFICATION_LABEL: Record<LocationVerification, string> = {
  sin_verificar: "Sin verificar",
  dentro: "Dentro del sitio",
  fuera: "Fuera del sitio",
};

const VERIFICATION_VARIANT: Record<LocationVerification, "outline" | "success" | "warning"> = {
  sin_verificar: "outline",
  dentro: "success",
  fuera: "warning",
};

/**
 * Personas › Ubicaciones (#1193): hours by location from the jornadas'
 * segments. Filters (Periodo, Persona, Área, Ubicación) live in the URL; the
 * report, its filter options and the person-day drawer are three queries
 * (`horario.*`) the page prefetches. Every figure is segment hours minus the
 * pauses inside them, computed on the server.
 */
export function UbicacionesScreen() {
  const searchParams = useSearchParams();
  const today = localDate(new Date());
  const filters = parseLocationFilters(searchParams, today);
  const reportFilters = toReportFilters(filters);
  const { data: counts } = useQuery(personasCountsOptions());
  const { data: report, isPending } = useQuery(locationReportOptions(reportFilters));
  const { data: options } = useQuery(locationReportFilterOptions());
  const [drawer, setDrawer] = useState<{ staffId: string; name: string } | null>(null);

  const setParam = (key: string, value: string | null) => replaceSearchParams({ [key]: value });
  const dates = useMemo(() => datesInRange(reportFilters.from, reportFilters.to), [reportFilters.from, reportFilters.to]);

  const total = report?.totalHours ?? 0;
  const kpis: KpiStripItem[] = report
    ? [
        { key: "total", label: "Horas totales", value: formatHours(report.totalHours) },
        { key: "oficina", label: "% Oficina", value: `${percentOf(report.byKind.oficina, total)}%`, secondary: formatHours(report.byKind.oficina) },
        {
          key: "home",
          label: "% Home office",
          value: `${percentOf(report.byKind.home_office, total)}%`,
          secondary: formatHours(report.byKind.home_office),
        },
        { key: "obra", label: "% Obra", value: `${percentOf(report.byKind.obra, total)}%`, secondary: formatHours(report.byKind.obra) },
        {
          key: "sin",
          label: "Jornadas sin ubicación",
          value: report.withoutLocation,
          tone: report.withoutLocation > 0 ? "destructive" : "default",
        },
      ]
    : [];

  const chartRows = (report?.byDay ?? []).map((d) => ({
    label: formatDayMonth(d.date),
    ...Object.fromEntries(REPORT_LOCATION_KINDS.map((kind) => [kind, d.hours[kind]])),
  }));
  const activeSeries = REPORT_LOCATION_KINDS.filter((kind) => (report?.byKind[kind] ?? 0) > 0);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Personas"
        description="Dónde trabaja el equipo: horas por ubicación, persona y sitio."
        actions={
          <a
            href={locationExportHref(reportFilters)}
            download
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Exportar CSV
          </a>
        }
      />
      <PersonasTabs active="ubicaciones" counts={counts} />

      <div className="flex flex-wrap items-center gap-4" role="group" aria-label="Filtros del reporte">
        <FilterSelect
          label="Periodo"
          value={filters.period}
          options={REPORT_PERIODS.map((p) => [p.value, p.label] as const)}
          allowAll={false}
          onChange={(v) => setParam(PERIODO_PARAM, v === "esta-semana" ? null : v)}
        />
        <FilterSelect
          label="Persona"
          value={reportFilters.staffId}
          options={(options?.people ?? []).map((p) => [p.id, p.name] as const)}
          onChange={(v) => setParam(PERSONA_FILTER_PARAM, v)}
        />
        <FilterSelect
          label="Área"
          value={reportFilters.areaId}
          options={(options?.areas ?? []).map((a) => [a.id, a.name] as const)}
          onChange={(v) => setParam(AREA_FILTER_PARAM, v)}
        />
        <FilterSelect
          label="Ubicación"
          value={reportFilters.kind}
          options={REPORT_LOCATION_KINDS.map((k) => [k, REPORT_LOCATION_LABEL[k]] as const)}
          onChange={(v) => setParam(UBICACION_PARAM, v)}
        />
      </div>

      {isPending || !report ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : report.byPerson.length === 0 ? (
        <EmptyState
          title="Sin jornadas en este periodo"
          description="Cambia el periodo o los filtros para ver las ubicaciones del equipo."
        />
      ) : (
        <>
          <KpiStrip items={kpis} />

          <Card>
            <CardHeader>
              <CardTitle>Horas por ubicación y día</CardTitle>
            </CardHeader>
            <CardContent>
              <LazyLocationHoursChart config={CHART_CONFIG} rows={chartRows} series={activeSeries} />
              <table className="sr-only">
                <caption>Horas por ubicación y día</caption>
                <thead>
                  <tr>
                    <th scope="col">Día</th>
                    {REPORT_LOCATION_KINDS.map((kind) => (
                      <th key={kind} scope="col">
                        {REPORT_LOCATION_LABEL[kind]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.byDay.map((d) => (
                    <tr key={d.date}>
                      <th scope="row">{formatDayMonthYear(d.date)}</th>
                      {REPORT_LOCATION_KINDS.map((kind) => (
                        <td key={kind}>{formatHours(d.hours[kind])}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Por persona</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Persona</TableHead>
                    {REPORT_LOCATION_KINDS.map((kind) => (
                      <TableHead key={kind} className="text-right">
                        {REPORT_LOCATION_LABEL[kind]}
                      </TableHead>
                    ))}
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Distribución</TableHead>
                    <TableHead className="text-right">Días en sitio</TableHead>
                    <TableHead>
                      <span className="sr-only">Detalle</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.byPerson.map((person) => {
                    const personTotal = totalOf(person.hours);
                    return (
                      <TableRow key={person.staffId}>
                        <TableCell className="font-medium">{person.name}</TableCell>
                        {REPORT_LOCATION_KINDS.map((kind) => (
                          <TableCell key={kind} className="text-right tabular-nums">
                            {person.hours[kind] > 0 ? formatHours(person.hours[kind]) : "—"}
                          </TableCell>
                        ))}
                        <TableCell className="text-right font-medium tabular-nums">{formatHours(personTotal)}</TableCell>
                        <TableCell className="min-w-32">
                          <ShareBar hours={person.hours} total={personTotal} name={person.name} />
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{person.daysOnSite}</TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setDrawer({ staffId: person.staffId, name: person.name })}
                          >
                            Ver detalle
                            <span className="sr-only"> de {person.name}</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Por sitio</CardTitle>
            </CardHeader>
            <CardContent>
              {report.bySite.length === 0 ? (
                <p className="text-sm text-muted-foreground">No hay horas en oficinas u obras en este periodo.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Sitio</TableHead>
                      <TableHead className="text-right">Horas</TableHead>
                      <TableHead className="text-right">Personas</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.bySite.map((site) => (
                      <TableRow key={site.siteId ?? site.projectId ?? site.name}>
                        <TableCell className="font-medium">{site.name}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatHours(site.hours)}</TableCell>
                        <TableCell className="text-right tabular-nums">{site.people}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <PersonDayDrawer
        person={drawer}
        dates={dates}
        defaultDate={reportFilters.to}
        onClose={() => setDrawer(null)}
      />
    </div>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
  allowAll = true,
}: {
  label: string;
  value: string | null;
  options: readonly (readonly [string, string])[];
  onChange(value: string | null): void;
  allowAll?: boolean;
}) {
  const items = { ...(allowAll ? { [ALL]: "Todos" } : {}), ...Object.fromEntries(options) };
  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-[11px] tracking-[0.08em] text-muted-foreground uppercase">{label}</span>
      <Select items={items} value={value ?? ALL} onValueChange={(v) => onChange(!v || v === ALL ? null : (v as string))}>
        <SelectTrigger aria-label={label} className="h-[30px] w-auto min-w-28 text-[12.5px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {allowAll ? <SelectItem value={ALL}>Todos</SelectItem> : null}
          {options.map(([id, name]) => (
            <SelectItem key={id} value={id}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** The share of each location in a person's hours, as one stacked bar with a text equivalent. */
function ShareBar({ hours, total, name }: { hours: LocationHours; total: number; name: string }) {
  const summary = REPORT_LOCATION_KINDS.filter((k) => hours[k] > 0)
    .map((k) => `${REPORT_LOCATION_LABEL[k]} ${percentOf(hours[k], total)}%`)
    .join(", ");
  return (
    <div role="img" aria-label={`Distribución de ${name}: ${summary || "sin horas"}`} className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
      {REPORT_LOCATION_KINDS.map((kind) =>
        hours[kind] > 0 && total > 0 ? (
          <div key={kind} className={KIND_BG[kind]} style={{ width: `${(hours[kind] / total) * 100}%` }} />
        ) : null,
      )}
    </div>
  );
}

function PersonDayDrawer({
  person,
  dates,
  defaultDate,
  onClose,
}: {
  person: { staffId: string; name: string } | null;
  dates: string[];
  defaultDate: string;
  onClose(): void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? defaultDate;
  return (
    <Sheet
      open={person !== null}
      onOpenChange={(open) => {
        if (!open) {
          setPicked(null);
          onClose();
        }
      }}
    >
      <SheetContent side="right" className="w-full sm:max-w-[520px]">
        <SheetHeader>
          <SheetTitle>{person?.name ?? "Detalle"}</SheetTitle>
          <SheetDescription>Etapas de la jornada por ubicación, con su origen y verificación.</SheetDescription>
        </SheetHeader>
        {person ? (
          <div className="flex flex-col gap-4 overflow-y-auto px-4 pb-4">
            <FilterSelect
              label="Día"
              value={date}
              options={[...dates].reverse().map((d) => [d, formatDayMonthYear(d)] as const)}
              allowAll={false}
              onChange={(v) => setPicked(v)}
            />
            <PersonDayBody key={`${person.staffId}:${date}`} staffId={person.staffId} date={date} />
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function PersonDayBody({ staffId, date }: { staffId: string; date: string }) {
  const { data, isPending, isError } = useQuery(locationPersonDayOptions(staffId, date));
  if (isPending) return <Skeleton className="h-32 w-full" />;
  if (isError || !data) return <p className="text-sm text-destructive-ink">No se pudo cargar el detalle.</p>;
  if (data.entries.length === 0) {
    return <EmptyState title="Sin jornada este día" description="No hay horas registradas para esta persona." />;
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Total del día: <span className="font-medium text-foreground tabular-nums">{formatHours(data.totalHours)}</span>
      </p>
      {data.entries.map((entry) => (
        <section key={entry.entryId} className="flex flex-col gap-2" aria-label={`Jornada de ${localHourMinute(new Date(entry.startedAt))}`}>
          <h3 className="text-sm font-medium">
            {localHourMinute(new Date(entry.startedAt))} – {entry.endedAt ? localHourMinute(new Date(entry.endedAt)) : "en curso"}
            <span className="ml-2 font-normal text-muted-foreground tabular-nums">{formatHours(entry.hours)}</span>
          </h3>
          {entry.pauseMinutes > 0 ? <p className="text-xs text-muted-foreground">Pausas: {entry.pauseMinutes} min</p> : null}
          {entry.segments.length === 0 ? (
            <p className="flex items-center gap-2 text-sm">
              <Badge variant="outline">Sin ubicación</Badge>
              <span className="text-muted-foreground">Origen: {SOURCE_LABEL[entry.source]}</span>
            </p>
          ) : (
            <ol className="flex flex-col gap-2">
              {entry.segments.map((segment) => (
                <li key={segment.id} className="flex flex-col gap-1 rounded-lg border bg-card px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <span aria-hidden="true" className={`size-2 rounded-full ${KIND_BG[segment.locationKind]}`} />
                      {REPORT_LOCATION_LABEL[segment.locationKind]}
                      {segment.label ? <span className="font-normal text-muted-foreground">· {segment.label}</span> : null}
                    </span>
                    <span className="text-sm tabular-nums">{formatHours(segment.hours)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {localHourMinute(new Date(segment.startedAt))} – {segment.endedAt ? localHourMinute(new Date(segment.endedAt)) : "en curso"}
                    {segment.pauseMinutes > 0 ? ` · pausas ${segment.pauseMinutes} min` : ""}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{SOURCE_LABEL[segment.source]}</Badge>
                    {segment.locationKind === "oficina" || segment.locationKind === "obra" ? (
                      <Badge variant={VERIFICATION_VARIANT[segment.verification]}>{VERIFICATION_LABEL[segment.verification]}</Badge>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      ))}
    </div>
  );
}
