"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useSuspenseQuery } from "@tanstack/react-query";
import { FolderKanban } from "lucide-react";

import { FiltersBar, type FiltersBarChip } from "@/components/patterns/FiltersBar";
import { ProjectTable, PersonCell, ProjectCell, type ProjectTableColumn } from "@/components/proyectos/ProjectTable";
import {
  DEFAULT_PORTFOLIO_FILTERS,
  NO_ETAPA_KEY,
  PORTFOLIO_CLEAR_FILTERS,
  PORTFOLIO_FILTER_GROUP,
  PORTFOLIO_NO_MATCH,
  applyPortfolioFilters,
  currentEtapaOf,
  formatDeliveryDate,
  listedProjects,
  orderedEtapas,
  parsePortfolioFilters,
  portfolioById,
  portfolioFilterGroups,
  portfolioFiltersSearch,
  realProgress,
  type PortfolioFilters,
  type PortfolioMostrar,
} from "@/components/proyectos/projects-portfolio-data";
import { ProyectosTerminados } from "@/components/proyectos/ProyectosTerminados";
import { useDeleteProject } from "@/components/proyectos/use-delete-project";
import { useProjectStatusActions } from "@/components/proyectos/use-project-status";
import { EmptyState } from "@/components/shell/EmptyState";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { AvatarGroup } from "@/components/v2/status/AvatarGroup";
import { EtapaBadge } from "@/components/v2/status/EtapaBadge";
import { ProgressBar } from "@/components/widgets/ProgressBar";
import type { ProyectosPageData } from "@/lib/loaders/proyectos";
import { progressToneForEtapa } from "@/lib/proyectos-v2/progress-tone";
import { proyectosPageOptions } from "@/lib/query/options/proyectos";
import type { ProjectListItem } from "@/lib/types/core";

export type ProjectsListViewProps = {
  /** The list section shown below the section tabs, KPIs and trend. */
  section: "en_proceso" | "terminados";
  /** "+ Nuevo proyecto" (the Nuevo proyecto page). */
  onNewProject: () => void;
};

export const PROJECTS_TABLE_LABEL = "Proyectos en proceso";
export const PROJECTS_SEARCH_LABEL = "Buscar proyecto";
export const PROJECTS_ALL_RESPONSABLES = "Todos los responsables";
export const PROJECTS_EMPTY_TITLE = "Aún no hay proyectos";
export const PROJECTS_EMPTY_DESCRIPTION = "Crea el primero para empezar a darle seguimiento.";
export const PROJECTS_NEW_LABEL = "Nuevo proyecto";

const ALL_RESPONSABLES = "todos";
const SEARCH_DEBOUNCE_MS = 300;

/**
 * The one projects list (Proyectos has a single experience), below the
 * section tabs, KPI tiles and trend: the FilterBar and the ProjectTable of En
 * proceso (Proyecto, Etapa, Avance, Tareas, Responsable, Equipo de apoyo,
 * Entrega and the ⋯ menu) or of Terminados.
 */
export function ProjectsListView({ section, onNewProject }: ProjectsListViewProps): ReactNode {
  if (section === "terminados") return <ProyectosTerminados />;
  return <ProjectsEnProceso onNewProject={onNewProject} />;
}

/** The En proceso list over `qk.proyectos.list()` (prefetched by the page). */
function ProjectsEnProceso({ onNewProject }: { onNewProject: () => void }): ReactNode {
  const { data } = useSuspenseQuery(proyectosPageOptions());
  return <EnProcesoContent data={data} onNewProject={onNewProject} />;
}

/** The support team's avatars and the "+N" of the people beyond the 4 the list carries. */
function SupportTeamCell({ project }: { project: ProjectListItem }): ReactNode {
  const support = project.supportTeam;
  if (!support || support.count === 0) return <span className="text-muted-foreground">—</span>;
  const more = support.count - support.members.length;
  return (
    <span className="inline-flex items-center gap-1.5">
      <AvatarGroup people={support.members} />
      {more > 0 ? <span className="font-mono text-xs text-muted-foreground">+{more}</span> : null}
    </span>
  );
}

function EnProcesoContent({ data, onNewProject }: { data: ProyectosPageData; onNewProject: () => void }): ReactNode {
  const { projects, portfolio, etapas, canCreateProject, viewerStaffId } = data;
  const canEditProjectGeneral = data.canEditProjectGeneral ?? false;
  const pathname = usePathname() ?? "/proyectos";
  const searchParams = useSearchParams();
  const searchKey = searchParams?.toString() ?? "";

  // Local filters follow the URL; a click updates them at once and writes the URL.
  const [filters, setFilters] = useState<PortfolioFilters>(() => parsePortfolioFilters(new URLSearchParams(searchKey)));
  const [prevSearchKey, setPrevSearchKey] = useState(searchKey);
  if (searchKey !== prevSearchKey) {
    setPrevSearchKey(searchKey);
    const parsed = parsePortfolioFilters(new URLSearchParams(searchKey));
    // The draft search keeps what is being typed (the URL holds it trimmed).
    setFilters((current) => (parsed.q === current.q.trim() ? { ...parsed, q: current.q } : parsed));
  }
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );

  const rows = useMemo(() => portfolioById(portfolio), [portfolio]);
  const listed = useMemo(() => listedProjects(projects), [projects]);
  // Etapa keys the URL may name; anything else is ignored.
  const knownEtapas = useMemo(() => {
    const keys = new Set(orderedEtapas(listed, etapas).map((t) => t.key));
    keys.add(NO_ETAPA_KEY);
    return keys;
  }, [listed, etapas]);
  const effective = useMemo<PortfolioFilters>(
    () => ({ ...filters, etapas: filters.etapas.filter((key) => knownEtapas.has(key)) }),
    [filters, knownEtapas],
  );
  const visible = useMemo(
    () => applyPortfolioFilters(projects, rows, effective, viewerStaffId),
    [projects, rows, effective, viewerStaffId],
  );
  const filterGroups = useMemo(
    () => portfolioFilterGroups(projects, rows, effective, viewerStaffId),
    [projects, rows, effective, viewerStaffId],
  );
  // Responsable filter: the people who lead a listed project.
  const responsables = useMemo(() => {
    const byId = new Map<string, string>();
    for (const project of listed) if (project.manager) byId.set(project.manager.id, project.manager.name);
    return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [listed]);

  const statusActions = useProjectStatusActions(projects, canEditProjectGeneral);
  const deleteProject = useDeleteProject();

  function writeUrl(next: PortfolioFilters) {
    const search = portfolioFiltersSearch(next, new URLSearchParams(window.location.search));
    // Filtering is client-side: no server render (Next mirrors `replaceState` into `useSearchParams`).
    window.history.replaceState(window.history.state, "", `${pathname}${search ? `?${search}` : ""}`);
  }

  function update(next: PortfolioFilters) {
    if (searchTimer.current) {
      clearTimeout(searchTimer.current);
      searchTimer.current = null;
    }
    setFilters(next);
    writeUrl(next);
  }

  function handleSearch(value: string) {
    const next = { ...filters, q: value };
    setFilters(next);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      searchTimer.current = null;
      writeUrl(next);
    }, SEARCH_DEBOUNCE_MS);
  }

  if (listed.length === 0) {
    return (
      <EmptyState
        icon={FolderKanban}
        title={PROJECTS_EMPTY_TITLE}
        description={canCreateProject ? PROJECTS_EMPTY_DESCRIPTION : undefined}
        action={canCreateProject ? { label: PROJECTS_NEW_LABEL, onClick: onNewProject } : undefined}
      />
    );
  }

  const columns: ProjectTableColumn<ProjectListItem>[] = [
    {
      key: "project",
      header: "Proyecto",
      className: "min-w-56",
      cell: (project) => (
        <ProjectCell id={project.id} name={project.name} client={project.client?.name ?? null} coverUrl={project.coverUrl ?? null} />
      ),
    },
    { key: "etapa", header: "Etapa", cell: (project) => <EtapaBadge etapa={currentEtapaOf(project)} /> },
    {
      key: "progress",
      header: "Avance",
      className: "min-w-40",
      cell: (project) => (
        <ProgressBar
          value={realProgress(project, rows.get(project.id))}
          tone={progressToneForEtapa(currentEtapaOf(project))}
          label={`Avance de ${project.name}`}
        />
      ),
    },
    {
      key: "tasks",
      header: "Tareas",
      cell: (project) => {
        const open = project.openTasks ?? project.taskCounts.open;
        return (
          <Badge variant="secondary" className="font-mono tabular-nums" title={`${open} ${open === 1 ? "tarea abierta" : "tareas abiertas"}`}>
            {open}
          </Badge>
        );
      },
    },
    { key: "manager", header: "Responsable", cell: (project) => <PersonCell person={project.manager} /> },
    { key: "team", header: "Equipo de apoyo", cell: (project) => <SupportTeamCell project={project} /> },
    {
      key: "delivery",
      header: "Entrega",
      cell: (project) =>
        project.endDate ? (
          <span className="font-mono text-xs">{formatDeliveryDate(project.endDate)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
  ];

  const hrefFor = (next: PortfolioFilters) => {
    const search = portfolioFiltersSearch(next, new URLSearchParams(searchKey));
    return `${pathname}${search ? `?${search}` : ""}`;
  };
  const group = (id: string) => filterGroups.find((g) => g.id === id)!;
  const etapaGroup = group(PORTFOLIO_FILTER_GROUP.etapa);
  const miosGroup = group(PORTFOLIO_FILTER_GROUP.mios);
  const pausadosGroup = group(PORTFOLIO_FILTER_GROUP.pausados);
  const mostrarGroup = group(PORTFOLIO_FILTER_GROUP.mostrar);

  const chips: FiltersBarChip[] = [
    ...etapaGroup.options.map((option) => {
      const next = effective.etapas.includes(option.value)
        ? effective.etapas.filter((key) => key !== option.value)
        : [...effective.etapas, option.value];
      return {
        key: `etapa-${option.value}`,
        label: option.label,
        count: option.count,
        pressed: effective.etapas.includes(option.value),
        href: hrefFor({ ...filters, etapas: next }),
        onSelect: () => update({ ...filters, etapas: next }),
      };
    }),
    {
      key: "mios",
      label: miosGroup.options[0]?.label ?? miosGroup.label,
      pressed: filters.mios,
      href: hrefFor({ ...filters, mios: !filters.mios }),
      onSelect: () => update({ ...filters, mios: !filters.mios }),
    },
    {
      key: "pausados",
      label: pausadosGroup.options[0]?.label ?? pausadosGroup.label,
      pressed: filters.pausados,
      href: hrefFor({ ...filters, pausados: !filters.pausados }),
      onSelect: () => update({ ...filters, pausados: !filters.pausados }),
    },
  ];
  const responsableSelect = (
    <Select
      key="responsable"
      items={{ [ALL_RESPONSABLES]: PROJECTS_ALL_RESPONSABLES, ...Object.fromEntries(responsables.map((p) => [p.id, p.name])) }}
      value={filters.responsable ?? ALL_RESPONSABLES}
      onValueChange={(value) => {
        const next = typeof value === "string" && value !== ALL_RESPONSABLES ? value : undefined;
        update({ ...filters, responsable: next });
      }}
    >
      <SelectTrigger aria-label="Responsable">
        <SelectValue placeholder="Responsable" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL_RESPONSABLES}>{PROJECTS_ALL_RESPONSABLES}</SelectItem>
        {responsables.map((person) => (
          <SelectItem key={person.id} value={person.id}>
            {person.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
  const mostrarSelect = (
    <Select
      key="mostrar"
      items={Object.fromEntries(mostrarGroup.options.map((o) => [o.value, o.label]))}
      value={filters.mostrar}
      onValueChange={(value) => {
        if (typeof value === "string") update({ ...filters, mostrar: value as PortfolioMostrar });
      }}
    >
      <SelectTrigger aria-label={mostrarGroup.label}>
        <SelectValue placeholder={mostrarGroup.label} />
      </SelectTrigger>
      <SelectContent>
        {mostrarGroup.options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <div className="flex min-w-0 flex-col gap-4" data-slot="projects-list">
      <FiltersBar
        chips={chips}
        selects={[responsableSelect, mostrarSelect]}
        search={{ value: filters.q, placeholder: PROJECTS_SEARCH_LABEL, onChange: handleSearch }}
      />
      {visible.length > 0 ? (
        <ProjectTable<ProjectListItem>
          label={PROJECTS_TABLE_LABEL}
          columns={columns}
          rows={visible}
          getRowId={(project) => project.id}
          getRowLabel={(project) => project.name}
          rowActions={(project) => [
            ...statusActions.rowActions(project.id),
            ...deleteProject.rowActions({ id: project.id, name: project.name }),
          ]}
          isRowMuted={(project) => project.status === "pausado"}
        />
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-xl border bg-card px-4 py-8 text-center text-[12.5px]">
          <p>{PORTFOLIO_NO_MATCH}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => update(DEFAULT_PORTFOLIO_FILTERS)}>
            {PORTFOLIO_CLEAR_FILTERS}
          </Button>
        </div>
      )}
      {deleteProject.dialog}
    </div>
  );
}
