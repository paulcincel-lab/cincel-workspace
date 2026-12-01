"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useState } from "react";

import { TeamTimeOffQueue } from "@/components/biblioteca/TeamTimeOffQueue";
import { coverageText } from "@/components/biblioteca/team-time-off-format";
import { formatMonthYear } from "@/components/biblioteca/vacation-format";
import { FiltersBar, type FiltersBarChip } from "@/components/patterns/FiltersBar";
import { EmptyState } from "@/components/shell/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import { buttonVariants } from "@/components/ui/shadcn/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { TeamTimeOffCalendar, TeamTimeOffLegend } from "@/components/widgets/TeamTimeOffCalendar";
import { teamTimeOffOptions } from "@/lib/query/options/vacations-team";
import { cn } from "@/lib/utils";
import {
  NO_FILTERS,
  coverageByArea,
  filterAbsences,
  filterOptions,
  filterPeople,
  monthDates,
  shiftMonth,
  type TeamTimeOffFilters,
} from "@/lib/vacations/team-time-off";

const TEAM_PATH = "/biblioteca/vacaciones/equipo";
const ALL = "__all__";

export type TeamTimeOffClientProps = {
  /** "YYYY-MM" of the calendar. */
  month: string;
};

/**
 * Tiempo libre del equipo: "Por decidir" (deciders only), the team calendar,
 * coverage by área and the Área / Puesto / Tipo filters. Reads
 * `vacations.team(month)`, seeded by the server page; a decision refreshes it.
 * Everyone sees the calendar, but the absence type reaches only the requester
 * and the deciders, so the Tipo filter and the type legend exist only for
 * them.
 */
export function TeamTimeOffClient({ month }: TeamTimeOffClientProps) {
  const { data } = useSuspenseQuery(teamTimeOffOptions(month));
  const [filters, setFilters] = useState<TeamTimeOffFilters>(NO_FILTERS);

  const dates = useMemo(() => monthDates(month), [month]);
  const options = useMemo(() => filterOptions(data.people), [data.people]);
  const people = useMemo(() => filterPeople(data.people, filters), [data.people, filters]);
  const visibleIds = useMemo(() => new Set(people.map((p) => p.staffId)), [people]);
  const absences = useMemo(
    () => filterAbsences(data.absences, filters).filter((a) => visibleIds.has(a.staffId)),
    [data.absences, filters, visibleIds],
  );
  const coverage = useMemo(
    () =>
      coverageByArea({
        people: data.people,
        absences: data.absences,
        dates,
        workDays: data.workDays,
        holidays: data.holidays,
      }).filter((row) => filters.area === null || row.area === filters.area),
    [data.people, data.absences, dates, data.workDays, data.holidays, filters.area],
  );
  const hasMasked = absences.some((a) => a.typeId === null);

  const monthLabel = formatMonthYear(month);
  const canFilterType = data.viewer.canDecide && data.types.length > 0;
  const typeChips: FiltersBarChip[] = canFilterType
    ? [
        { key: "todos", label: "Todos los tipos", pressed: filters.typeId === null, href: `${TEAM_PATH}?mes=${month}`, onSelect: () => setFilters((f) => ({ ...f, typeId: null })) },
        ...data.types.map((t) => ({
          key: t.id,
          label: t.name,
          colorVar: `--chart-${t.colorSlot}`,
          pressed: filters.typeId === t.id,
          href: `${TEAM_PATH}?mes=${month}`,
          onSelect: () => setFilters((f) => ({ ...f, typeId: t.id })),
        })),
      ]
    : [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Tiempo libre del equipo"
        description="Quién está fuera, cuántos de cada área y las solicitudes que esperan una decisión."
        breadcrumb={[
          { label: "Biblioteca", href: "/biblioteca" },
          { label: "Mis vacaciones", href: "/biblioteca/vacaciones" },
          { label: "Tiempo libre del equipo" },
        ]}
      />

      {data.viewer.canDecide ? <TeamTimeOffQueue queue={data.queue} /> : null}

      <section aria-label="Calendario del equipo" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground">{`Calendario · ${monthLabel}`}</h2>
          <nav aria-label="Mes del calendario" className="flex items-center gap-1">
            <Link
              href={`${TEAM_PATH}?mes=${shiftMonth(month, -1)}`}
              aria-label="Mes anterior"
              className={cn(buttonVariants({ variant: "outline", size: "icon-sm" }))}
            >
              <ChevronLeftIcon aria-hidden="true" />
            </Link>
            <Link
              href={`${TEAM_PATH}?mes=${shiftMonth(month, 1)}`}
              aria-label="Mes siguiente"
              className={cn(buttonVariants({ variant: "outline", size: "icon-sm" }))}
            >
              <ChevronRightIcon aria-hidden="true" />
            </Link>
          </nav>
        </div>

        <FiltersBar
          chips={typeChips}
          selects={[
            <FilterSelect
              key="area"
              label="Área"
              value={filters.area}
              options={options.areas}
              onChange={(area) => setFilters((f) => ({ ...f, area }))}
            />,
            <FilterSelect
              key="puesto"
              label="Puesto"
              value={filters.puesto}
              options={options.puestos}
              onChange={(puesto) => setFilters((f) => ({ ...f, puesto }))}
            />,
          ]}
        />

        {people.length === 0 ? (
          <EmptyState title="Nadie coincide con los filtros" description="Quita un filtro para ver al equipo." />
        ) : (
          <>
            <TeamTimeOffCalendar
              dates={dates}
              people={people}
              absences={absences}
              holidays={data.holidays}
              workDays={data.workDays}
              types={data.types}
              label={monthLabel}
            />
            <TeamTimeOffLegend types={data.types} hasMasked={hasMasked} />
          </>
        )}
      </section>

      <CoverageSection rows={coverage} monthLabel={monthLabel} />
    </div>
  );
}

function CoverageSection({ rows, monthLabel }: { rows: ReturnType<typeof coverageByArea>; monthLabel: string }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="text-base font-semibold text-foreground">
        Cobertura por área
      </h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{`Nadie de ninguna área está fuera en ${monthLabel}.`}</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm text-foreground">
          {rows.map((row) => (
            <li key={row.area}>{coverageText(row)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | null;
  options: string[];
  onChange(next: string | null): void;
}) {
  const items = { [ALL]: `${label}: todas`, ...Object.fromEntries(options.map((o) => [o, o])) };
  return (
    <Select items={items} value={value ?? ALL} onValueChange={(next) => onChange(!next || next === ALL ? null : (next as string))}>
      <SelectTrigger aria-label={label} className="w-auto min-w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{`${label}: todas`}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
