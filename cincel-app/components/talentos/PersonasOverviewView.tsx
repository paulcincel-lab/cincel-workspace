"use client";

import { useDeferredValue, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { LayoutGrid, List, SearchX, Users } from "lucide-react";

import { MemberEditorDrawer } from "@/components/equipo/MemberEditorDrawer";
import { PersonasTabs } from "@/components/personas/PersonasTabs";
import { EmptyState } from "@/components/shell/EmptyState";
import { PersonaCard } from "@/components/talentos/PersonaCard";
import { PersonasList } from "@/components/talentos/PersonasList";
import { Button } from "@/components/ui/shadcn/button";
import { Card } from "@/components/ui/shadcn/card";
import { FiltersBar, type FiltersBarField } from "@/components/patterns/FiltersBar";
import { KpiTile } from "@/components/v2/layout/KpiRow";
import { PageHeader } from "@/components/widgets/PageHeader";
import { PeopleLoadBoard } from "@/components/widgets/PeopleLoadBoard";
import { LazyDonutChart } from "@/components/widgets/charts/lazy";
import { SYSTEM_ADMIN_ROLE } from "@/lib/data/roles";
import { MEMBER_AVAILABILITY_OPTIONS } from "@/lib/equipo/availability-options";
import { useMemberEditor } from "@/lib/equipo/use-member-editor";
import { activosSummary, formatCount } from "@/lib/personas-v2/view";
import { DEFAULT_PERSONAS_FILTERS, parsePersonasFilters, personasFiltersSearch } from "@/lib/personas-v2/url";
import { personasCountsOptions, personasEquipoOptions, personasPositionsOptions } from "@/lib/query/options/personas";
import { personasOverviewOptions } from "@/lib/query/options/talentos-v2";
import { selectCurrentUser, useSessionStore } from "@/lib/stores/session-store";
import { usePersonasUi } from "@/lib/stores/personas-ui";
import {
  PERSONAS_ESTADO_LABEL,
  type PersonasEstado,
  type PersonasLayout,
  type PersonasOverviewFilters,
} from "@/lib/types/talentos-v2";

/**
 * The Personas overview (slide 11, D10, D11): header ("Equipo", "Personas",
 * "Agregar persona"), the Personas tabs, the KPI row (Personas total, one tile
 * per área that filters by it, and the Activos ring with its Activos /
 * Vacaciones legend), the FilterBar (search, Área, Estado and the cards / list
 * toggle, the only view switch), and the cards or the list. "Personas por
 * etapa" and "Carga de las próximas 4 semanas" stay below (D10).
 *
 * The filters live in the URL (written with `history.replaceState`, no
 * navigation); the overview reads `personas.overview(filters)`, the tiles
 * count the whole team, so they stay put while the cards narrow down.
 */
export type PersonasOverviewViewProps = {
  /** The filters of the request URL; the live ones come from the URL on the client. */
  filters: PersonasOverviewFilters;
  className?: string;
};

export const PERSONAS_TITLE = "Personas";
export const PERSONAS_EYEBROW = "Equipo";
export const PERSONAS_DESCRIPTION = "Conoce al equipo, sus roles, proyectos y disponibilidad.";
export const PERSONAS_SEARCH_LABEL = "Buscar persona";
export const PERSONAS_AREAS_LABEL = "Personas por área";
export const PERSONAS_LAYOUT_LABEL = "Vista de las personas";
const SEARCH_DEBOUNCE_MS = 250;

const LAYOUTS: { id: PersonasLayout; label: string; icon: typeof LayoutGrid }[] = [
  { id: "tarjetas", label: "Ver como tarjetas", icon: LayoutGrid },
  { id: "lista", label: "Ver como lista", icon: List },
];

/** The Activos ring card: "N Activos" with the Activos / Vacaciones legend. */
export function ActivosRing({ activos, enVacaciones }: { activos: number; enVacaciones: number }): ReactNode {
  const segments = [
    { key: "activos", label: "Activos", value: activos, fill: "var(--chart-1)" },
    { key: "vacaciones", label: "Vacaciones", value: enVacaciones, fill: "var(--chart-2)" },
  ];
  const visible = segments.filter((s) => s.value > 0);
  const config = Object.fromEntries(segments.map((s) => [s.key, { label: s.label, color: s.fill }]));
  return (
    <Card data-slot="activos-ring" className="flex-row items-center gap-4 px-5">
      <div role="img" aria-label={activosSummary(activos, enVacaciones)} className="relative size-20 shrink-0">
        <LazyDonutChart
          config={config}
          data={visible.map((s) => ({ key: s.key, value: s.value, fill: s.fill }))}
          innerRadius={28}
          outerRadius={40}
          gap={visible.length > 1 ? 2 : 0}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <div>
          <span data-slot="kpi-value" className="font-mono text-[30px] leading-none font-semibold tabular-nums">
            {formatCount(activos)}
          </span>{" "}
          <span className="text-sm font-medium">Activos</span>
        </div>
        <ul aria-label="Leyenda" className="flex flex-col gap-1 text-xs text-muted-foreground">
          {segments.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.fill }} />
              <span>{s.label}</span>
              <span className="font-mono tabular-nums">{formatCount(s.value)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

export function PersonasOverviewView({ filters: initial, className }: PersonasOverviewViewProps): ReactNode {
  const searchParams = useSearchParams();
  const searchKey = searchParams?.toString() ?? null;
  const live = useMemo(
    () => (searchKey === null ? initial : parsePersonasFilters(Object.fromEntries(new URLSearchParams(searchKey)))),
    [searchKey, initial],
  );
  // The cards of the previous filters stay while the next ones load (no fallback flash).
  const filters = useDeferredValue(live);
  const stale = filters !== live;

  const { data } = useSuspenseQuery(personasOverviewOptions(filters));
  const { data: equipo } = useSuspenseQuery(personasEquipoOptions());
  const { data: counts } = useQuery(personasCountsOptions());

  const layout = usePersonasUi((s) => s.layout);
  const { setLayout } = usePersonasUi.getState();

  const authenticatedUser = useSessionStore(selectCurrentUser);
  const editor = useMemberEditor({ authenticatedUser });
  const isAdministrator = authenticatedUser?.access === SYSTEM_ADMIN_ROLE;
  const canCreate = equipo.canCreate;
  const { data: positionOptions = [] } = useQuery({
    ...personasPositionsOptions(),
    enabled: canCreate && editor.showEditor,
  });

  const [draftQ, setDraftQ] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function writeUrl(next: PersonasOverviewFilters) {
    const search = personasFiltersSearch(next, new URLSearchParams(window.location.search));
    window.history.replaceState(null, "", `${window.location.pathname}${search ? `?${search}` : ""}`);
  }

  function update(patch: Partial<PersonasOverviewFilters>) {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    writeUrl({ ...live, ...patch });
    setDraftQ(null);
  }

  function handleSearch(value: string) {
    setDraftQ(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      writeUrl({ ...live, q: value });
      setDraftQ(null);
    }, SEARCH_DEBOUNCE_MS);
  }

  const fields: FiltersBarField[] = [
    {
      key: "area",
      label: "Área",
      allLabel: "Todas",
      value: filters.area,
      options: data.areas.map((a) => ({ value: a.area, label: a.area })),
      onChange: (value) => update({ area: value }),
    },
    {
      key: "estado",
      label: "Estado",
      allLabel: PERSONAS_ESTADO_LABEL.todos,
      value: filters.estado === "todos" ? null : filters.estado,
      options: (["activos", "vacaciones"] as const).map((e) => ({ value: e, label: PERSONAS_ESTADO_LABEL[e] })),
      onChange: (value) => update({ estado: (value ?? "todos") as PersonasEstado }),
    },
  ];

  const filtered =
    filters.q.trim() !== "" || filters.area !== null || filters.estado !== DEFAULT_PERSONAS_FILTERS.estado;

  let body: ReactNode;
  if (data.total === 0) {
    body = (
      <EmptyState
        icon={Users}
        title="Aún no hay personas en el equipo"
        action={canCreate ? { label: "Agregar persona", onClick: editor.openAddEditor } : undefined}
      />
    );
  } else if (data.cards.length === 0) {
    body = (
      <EmptyState
        icon={SearchX}
        title="Ninguna persona coincide"
        description={filtered ? "Prueba con otra búsqueda o quita los filtros." : undefined}
        action={filtered ? { label: "Quitar filtros", onClick: () => update(DEFAULT_PERSONAS_FILTERS) } : undefined}
      />
    );
  } else if (layout === "lista") {
    body = <PersonasList people={data.cards} />;
  } else {
    body = (
      <section aria-label="Personas" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {data.cards.map((person) => (
          <PersonaCard key={person.id} person={person} />
        ))}
      </section>
    );
  }

  return (
    <div className={`flex flex-col gap-4 ${className ?? ""}`.trim()}>
      <PageHeader
        estilo={false}
        breadcrumb={[{ label: PERSONAS_EYEBROW }]}
        title={PERSONAS_TITLE}
        description={PERSONAS_DESCRIPTION}
        actions={canCreate ? <Button onClick={editor.openAddEditor}>Agregar persona</Button> : null}
      />
      <PersonasTabs active="equipo" counts={counts} />

      <section aria-label={PERSONAS_AREAS_LABEL} className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
        <KpiTile size="lg" label="Personas" value={formatCount(data.total)} caption="en el equipo" />
        {data.areas.map((area) => {
          const pressed = filters.area === area.area;
          return (
            <KpiTile
              key={area.area}
              size="lg"
              label={area.area}
              value={formatCount(area.count)}
              pressed={pressed}
              selected={pressed}
              onToggle={() => update({ area: pressed ? null : area.area })}
            />
          );
        })}
        <ActivosRing activos={data.activos} enVacaciones={data.enVacaciones} />
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <FiltersBar
          search={{ value: draftQ ?? filters.q, placeholder: PERSONAS_SEARCH_LABEL, onChange: handleSearch }}
          fields={fields}
        />
        <div role="group" aria-label={PERSONAS_LAYOUT_LABEL} className="flex items-center gap-1">
          {LAYOUTS.map(({ id, label, icon: Icon }) => (
            <Button
              key={id}
              variant={layout === id ? "default" : "outline"}
              size="icon"
              aria-pressed={layout === id}
              aria-label={label}
              title={label}
              onClick={() => setLayout(id)}
            >
              <Icon aria-hidden="true" />
            </Button>
          ))}
        </div>
      </div>

      <div aria-busy={stale} data-stale={stale || undefined}>
        {body}
      </div>

      {equipo.people.length > 0 ? (
        <PeopleLoadBoard people={equipo.people} etapas={equipo.etapas} canAssign={equipo.canAssign} sections="below" />
      ) : null}

      {canCreate ? (
        <MemberEditorDrawer
          show={editor.showEditor}
          onClose={editor.closeEditor}
          editingId={editor.editingId}
          draft={editor.draft}
          onChangeDraft={editor.setDraft}
          formError={editor.formError}
          onSave={editor.saveMember}
          saving={editor.saving}
          accessPreviewState={editor.accessPreviewState}
          isEditingSelfProtectedAdmin={editor.isEditingSelfProtectedAdmin}
          teamCapabilities={editor.teamCapabilities}
          availabilityOptions={MEMBER_AVAILABILITY_OPTIONS}
          positionOptions={positionOptions}
          canManagePositions={isAdministrator}
          googleManaged={editor.editingGoogleManaged}
          googleAccess={editor.editingGoogleAccess}
          canRecheckAccess={isAdministrator}
          canEditHireDate={editor.canEditHireDate}
          leaderOptions={equipo.people.map((p) => ({ id: p.id, name: p.name }))}
        />
      ) : null}
    </div>
  );
}
