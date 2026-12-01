"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderKanban, Plus } from "lucide-react";

import {
  NO_ETAPA_KEY,
  NO_ETAPA_LABEL,
  PORTFOLIO_ANALITICO_DESCRIPTION,
  PROJECT_TASKS_TOGGLE_LABEL,
  PORTFOLIO_CLEAR_FILTERS,
  PORTFOLIO_FILTER_GROUP,
  PORTFOLIO_NO_MATCH,
  PORTFOLIO_SORTABLE_COLUMNS,
  PROJECTS_BY_ETAPA_TITLE,
  PROJECTS_TITLE,
  DEFAULT_PORTFOLIO_FILTERS,
  applyPortfolioFilters,
  delayText,
  deviationText,
  deviationTone,
  formatDeliveryDate,
  initialsOf,
  initialSortDirection,
  listedProjects,
  orderedEtapas,
  parsePortfolioFilters,
  percentText,
  portfolioById,
  portfolioColumns,
  portfolioCsv,
  portfolioCsvFileName,
  portfolioFilterGroups,
  portfolioFiltersSearch,
  portfolioHeat,
  portfolioHeatLegend,
  portfolioKpis,
  portfolioTable,
  projectOpenTasksFilters,
  sortPortfolioRows,
  type PortfolioFilters,
  type PortfolioMostrar,
  type PortfolioSortKey,
  type PortfolioTableRow,
} from "@/components/proyectos/projects-portfolio-data";
import { EmptyState } from "@/components/shell/EmptyState";
import { ErrorState } from "@/components/shell/ErrorState";
import ExportMenu from "@/components/ui/ExportMenu";
import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount } from "@/components/ui/shadcn/avatar";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/shadcn/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { FiltersBar, type FiltersBarChip } from "@/components/patterns/FiltersBar";
import { ProjectThumb } from "@/components/widgets/ProjectThumb";
import { useProjectStatusActions } from "@/components/proyectos/use-project-status";
import { PROYECTOS_SECCIONES_ENABLED } from "@/lib/proyectos-v2/flags";
import { PROYECTOS_PAGE_DESCRIPTION } from "@/lib/proyectos-v2/sections";
import { EXTRA_ANALITICO_COLUMNS, selectShownColumns, useProyectosColumns } from "@/lib/stores/proyectos-columns-store";
import { Input } from "@/components/ui/shadcn/input";
import { Skeleton } from "@/components/ui/shadcn/skeleton";
import { FilterCard, type FilterGroup } from "@/components/widgets/FilterCard";
import { GroupedTable, type Group, type RowDetail } from "@/components/widgets/GroupedTable";
import { useDeleteProject } from "@/components/proyectos/use-delete-project";
import { KpiStrip } from "@/components/widgets/KpiStrip";
import { PageHeader } from "@/components/widgets/PageHeader";
import { ProjectAnaliticoTasks } from "@/components/widgets/ProjectAnaliticoTasks";
import { CLEAR_LABEL } from "@/components/widgets/editable-cell";
import { PORTFOLIO_COMMIT_KEYS, portfolioEditColumns } from "@/components/widgets/proyectos-cell-edits";
import { CellCommitProvider } from "@/components/widgets/use-cell-commit";
import { HEAT_CELL_CLASS } from "@/components/widgets/record-table-format";
import type { ProyectosPageData } from "@/lib/loaders/proyectos";
import { catalogStaffOptions } from "@/lib/query/options/catalog";
import { proyectosPageOptions } from "@/lib/query/options/proyectos";
import { prefetchTareasListFirstPages } from "@/lib/query/options/tareas";
import { etapaColorVar } from "@/lib/etapas/compat";
import { cn } from "@/lib/utils";

/**
 * /proyectos in Analítico (#994, frame `Proyectos-Analitico`): header with
 * Exportar (CSV of the visible rows) and Nuevo proyecto, one `FilterCard`
 * (Mostrar, Etapa multi-select, Solo míos, Incluir pausados, search), the
 * `KpiStrip`, the "Proyectos por etapa" card (stacked bar and a legend whose
 * segments filter by etapa, expand / collapse all) and the portfolio in a
 * `GroupedTable`: one row per project (#1042), sortable, with heat cells and
 * totals. Etapa is a column and a filter, never a group: a project without
 * one is a row like the rest. Each project row expands into its open tasks
 * (`ProjectAnaliticoTasks`, loaded on first expand).
 *
 * Filters run on the client over `qk.proyectos.list()` (prefetched by the
 * page) and live in the URL (`mostrar`, `etapa`, `mios`, `pausados`, `q`),
 * written with `router.replace`. KPIs, the etapa bar and the totals are all
 * computed from the visible rows. "Nuevo proyecto" calls `onNewProject`;
 * without it, it sets `?nuevo=1`, which the page's create dialog listens to.
 *
 * Etapa actual and Responsable edit in place (#1026, `portfolioEditColumns`):
 * the other columns are calculated and stay inert.
 */
export type ProjectsAnaliticoLayoutProps = {
  /** Opens the create dialog. */
  onNewProject?(): void;
};

export const ANALITICO_SEARCH_LABEL = "Buscar proyectos";
export const ANALITICO_ERROR_TITLE = "No se pudieron cargar los proyectos";
export const ANALITICO_EMPTY_TITLE = "Aún no hay proyectos";
export const ANALITICO_NEW_PROJECT_LABEL = "Nuevo proyecto";
export const ANALITICO_EXPAND_ALL = "Expandir todo";
export const ANALITICO_COLLAPSE_ALL = "Contraer todo";
/** The table's accessible name (the etapa card above is "Proyectos por etapa"). */
export const PORTFOLIO_TABLE_LABEL = "Portafolio de proyectos";
/** The etapa bar's legend: each segment filters by its etapa. */
export const ETAPA_SEGMENTS_LABEL = "Filtrar por etapa";
export const ANALITICO_TASKS_COLUMN_LABEL = "Tareas";
export const ANALITICO_TEAM_COLUMN_LABEL = "Equipo de apoyo";
export const ANALITICO_COLUMNS_MENU_LABEL = "Columnas";
export const ANALITICO_SEARCH_PROJECT_LABEL = "Buscar proyecto";
export const ANALITICO_ALL_RESPONSABLES = "Todos los responsables";
const ALL_RESPONSABLES = "todos";

const NEW_PROJECT_PARAM = "nuevo";
const SEARCH_DEBOUNCE_MS = 300;
/** A project created this recently flashes (`row-new`) when the list shows it. */
const NEW_ROW_MS = 60_000;

type Sort = { key: PortfolioSortKey; direction: "asc" | "desc" } | null;
const ROWS_GROUP_ID = "proyectos";

const SEGMENT_LABEL = "font-mono text-[11px] uppercase tracking-[.08em] text-muted-foreground";

/** Loading: header, 5 KPI blocks, the filter block and an 8-row table. */
export function ProjectsAnaliticoSkeleton(): ReactNode {
  return (
    <div role="status" className="flex flex-col gap-5" aria-busy="true" aria-label="Cargando proyectos">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-12 rounded-md" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className={cn("h-[78px] rounded-xl", i === 4 && "col-span-2 lg:col-span-1")} />
        ))}
      </div>
      <div className="flex flex-col gap-1 rounded-xl border p-3">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-9" />
        ))}
      </div>
    </div>
  );
}

/** Pressed toggles in a labelled group (Etapa multi-select, Solo míos, Incluir pausados). */
function ToggleGroup({
  group,
  selected,
  onToggle,
  showLabel,
}: {
  group: FilterGroup;
  selected: string[];
  onToggle(value: string): void;
  showLabel: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {showLabel ? <span className={SEGMENT_LABEL}>{group.label}</span> : null}
      <div role="group" aria-label={group.label} className="flex flex-wrap items-center gap-0.5 rounded-lg border p-0.5">
        {group.options.map((option) => {
          const pressed = selected.includes(option.value);
          return (
            <Button
              key={option.value}
              type="button"
              size="sm"
              variant={pressed ? "default" : "ghost"}
              aria-pressed={pressed}
              onClick={() => onToggle(option.value)}
            >
              {option.color ? (
                <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: option.color }} />
              ) : null}
              {option.label}
              {option.count !== undefined ? (
                <span className={cn("font-mono", pressed ? "text-primary-foreground" : "text-muted-foreground")}>{option.count}</span>
              ) : null}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

/** Starts a download of `text` as `fileName`. */
function downloadText(fileName: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** The Analítico body over loaded page data. */
function AnaliticoContent({ data, onNewProject }: { data: ProyectosPageData; onNewProject(): void }) {
  const { projects, portfolio, etapas, canSeeAdminData, canCreateProject, canChangeProjectStage, viewerStaffId } = data;
  const canEditProjectGeneral = data.canEditProjectGeneral ?? false;
  const qc = useQueryClient();
  const staffQuery = useQuery({ ...catalogStaffOptions(), enabled: canEditProjectGeneral });
  const router = useRouter();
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

  const [sort, setSort] = useState<Sort>(null);
  // Project rows whose tasks are shown; each loads them on its first expand.
  const [openProjects, setOpenProjects] = useState<ReadonlySet<string>>(() => new Set());
  const [mountedAt] = useState(() => Date.now());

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
  const kpis = useMemo(() => portfolioKpis(visible, rows, new Date(mountedAt)), [visible, rows, mountedAt]);
  const table = useMemo(() => portfolioTable(visible, rows, etapas, { canSeeAdminData }), [visible, rows, etapas, canSeeAdminData]);
  const tableRows = useMemo(() => sortPortfolioRows(table.rows, sort), [table.rows, sort]);
  const groups = useMemo<Group<PortfolioTableRow>[]>(
    () => (tableRows.length > 0 ? [{ id: ROWS_GROUP_ID, label: PORTFOLIO_TABLE_LABEL, metrics: [], rows: tableRows, headless: true }] : []),
    [tableRows],
  );
  const projectsById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  // Responsable: the staff catalog; the projects' own people until it loads.
  const staff = useMemo(() => {
    if (staffQuery.data) return staffQuery.data;
    const byId = new Map<string, { id: string; name: string }>();
    for (const p of projects) for (const s of [p.manager, p.coordinator, ...p.members]) if (s) byId.set(s.id, s);
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [staffQuery.data, projects]);
  const columns = useMemo(
    () =>
      portfolioEditColumns(portfolioColumns({ canSeeAdminData }), {
        qc,
        projects: projectsById,
        etapas,
        staff,
        canChangeProjectStage,
        canEditProjectGeneral,
        canSeeAdminData,
      }),
    [canSeeAdminData, qc, projectsById, etapas, staff, canChangeProjectStage, canEditProjectGeneral],
  );
  // Sections on: the slide's table (Tareas and Equipo de apoyo added), today's analytic columns behind "Columnas".
  const shownExtra = useProyectosColumns(selectShownColumns);
  const tableColumns = useMemo(() => {
    if (!PROYECTOS_SECCIONES_ENABLED) return columns;
    const extras: readonly string[] = EXTRA_ANALITICO_COLUMNS;
    const visible = columns.filter((c) => !extras.includes(c.key) || shownExtra.includes(c.key));
    const at = visible.findIndex((c) => c.key === "real") + 1;
    const added = [
      { key: "tasks", label: ANALITICO_TASKS_COLUMN_LABEL, width: 90 },
      { key: "team", label: ANALITICO_TEAM_COLUMN_LABEL, width: 150 },
    ];
    return [...visible.slice(0, at), ...added, ...visible.slice(at)];
  }, [columns, shownExtra]);
  const extraColumns = useMemo(() => columns.filter((c) => (EXTRA_ANALITICO_COLUMNS as readonly string[]).includes(c.key)), [columns]);
  const toggleColumn = useProyectosColumns((s) => s.toggle);
  const statusActions = useProjectStatusActions(projects, canEditProjectGeneral);
  const createdAt = useMemo(() => new Map(projects.map((p) => [p.id, Date.parse(p.createdAt)])), [projects]);

  const staffRefs = useMemo(() => staff.map((s) => ({ id: s.id, name: s.name })), [staff]);
  // Row menu "Eliminar proyecto" (#1050), only with `canDeleteProject`.
  const deleteProject = useDeleteProject();

  function writeUrl(next: PortfolioFilters) {
    const search = portfolioFiltersSearch(next, new URLSearchParams(window.location.search));
    router.replace(`${pathname}${search ? `?${search}` : ""}`, { scroll: false });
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

  function toggleEtapa(key: string) {
    const etapasNext = effective.etapas.includes(key) ? effective.etapas.filter((k) => k !== key) : [...effective.etapas, key];
    update({ ...filters, etapas: etapasNext });
  }

  function toggleFlag(field: "mios" | "pausados") {
    update({ ...filters, [field]: !filters[field] });
  }

  function handleSort(key: string) {
    const column = key as PortfolioSortKey;
    setSort((current) =>
      current && current.key === column
        ? { key: column, direction: current.direction === "desc" ? "asc" : "desc" }
        : { key: column, direction: initialSortDirection(column) },
    );
  }

  // "Expandir todo" (#1051): one request seeds the first page of every project, then the rows open
  // (one query per project otherwise).
  const [expandingAll, setExpandingAll] = useState(false);
  async function expandAll(ids: string[]) {
    setExpandingAll(true);
    try {
      await prefetchTareasListFirstPages(qc, ids.map(projectOpenTasksFilters));
    } catch {
      // Each row then loads its own page and shows its own error.
    } finally {
      setExpandingAll(false);
      setOpenProjects(new Set(ids));
    }
  }

  // Stable across renders (#1051): a new `rowDetail` / `isRowMuted` each render redrew every row.
  const rowDetail = useMemo<RowDetail<PortfolioTableRow>>(
    () => ({
      isOpen: (row) => openProjects.has(row.id),
      onToggle: (row) =>
        setOpenProjects((current) => {
          const next = new Set(current);
          if (next.has(row.id)) next.delete(row.id);
          else next.add(row.id);
          return next;
        }),
      label: (row) => PROJECT_TASKS_TOGGLE_LABEL(row.name),
      render: (row) => (
        <ProjectAnaliticoTasks project={{ id: row.id, name: row.name }} etapas={etapas} staff={staffRefs} overdue={row.overdue} />
      ),
    }),
    [openProjects, etapas, staffRefs],
  );
  const isRowMuted = useCallback((row: PortfolioTableRow) => projectsById.get(row.id)?.status === "pausado", [projectsById]);

  function handleExport() {
    downloadText(portfolioCsvFileName(new Date()), portfolioCsv(tableRows, { canSeeAdminData }), "text/csv;charset=utf-8");
  }

  function renderCell(key: string, row: PortfolioTableRow): ReactNode | undefined {
    const heat = portfolioHeat(key, row);
    const heated = (content: ReactNode) =>
      heat ? <span className={cn("inline-block rounded px-1.5 py-0.5", HEAT_CELL_CLASS[heat])}>{content}</span> : content;
    switch (key) {
      case "name": {
        const label = (
          <div className="flex max-w-full min-w-0 flex-col">
            <Link href={`/proyectos/${row.id}`} title={row.name} className="truncate font-medium underline-offset-3 hover:underline">
              {row.name}
            </Link>
            {row.client ? (
              <span className="truncate text-xs text-muted-foreground" title={row.client}>
                {row.client}
              </span>
            ) : null}
          </div>
        );
        if (!PROYECTOS_SECCIONES_ENABLED) return label;
        return (
          <div className="flex min-w-0 items-center gap-3">
            <ProjectThumb name={row.name} src={projectsById.get(row.id)?.coverUrl ?? null} />
            {label}
          </div>
        );
      }
      case "tasks":
        return (
          <Badge variant="secondary" className="font-mono tabular-nums" title={`${row.open} ${row.open === 1 ? "tarea abierta" : "tareas abiertas"}`}>
            {row.open}
          </Badge>
        );
      case "team": {
        const support = projectsById.get(row.id)?.supportTeam;
        if (!support || support.count === 0) return <span className="text-muted-foreground">—</span>;
        const names = support.members.map((m) => m.name).join(", ");
        const more = support.count - support.members.length;
        return (
          <AvatarGroup role="img" aria-label={`Equipo de apoyo: ${names}${more > 0 ? ` y ${more} más` : ""}`}>
            {support.members.map((member) => (
              <Avatar key={member.id} size="sm" aria-hidden="true" title={member.name}>
                <AvatarFallback>{initialsOf(member.name)}</AvatarFallback>
              </Avatar>
            ))}
            {more > 0 ? <AvatarGroupCount aria-hidden="true">+{more}</AvatarGroupCount> : null}
          </AvatarGroup>
        );
      }
      case "etapa": {
        const project = projectsById.get(row.id);
        const etapa = project && !project.needsEtapa ? (project.currentWorkflow ?? project.etapas.find((t) => t.current) ?? null) : null;
        return etapa ? (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: etapaColorVar(etapa.key) }} />
            <span className="truncate">{etapa.name}</span>
          </span>
        ) : (
          <span className="text-muted-foreground">{NO_ETAPA_LABEL}</span>
        );
      }
      case "manager": {
        const manager = projectsById.get(row.id)?.manager;
        return manager ? (
          <span className="block max-w-[170px] truncate">{manager.name}</span>
        ) : (
          <span className="text-muted-foreground">{CLEAR_LABEL.person}</span>
        );
      }
      case "real": {
        const color = row.etapaKey ? etapaColorVar(row.etapaKey) : "var(--muted-foreground)";
        return (
          <span className="inline-flex items-center justify-end gap-2">
            <span
              aria-hidden="true"
              className="relative h-1.5 w-20 overflow-hidden rounded-full bg-muted"
            >
              <span className="grow absolute inset-y-0 left-0 rounded-full" style={{ width: `${row.real}%`, backgroundColor: color }} />
            </span>
            <span className="font-mono">{percentText(row.real)}</span>
          </span>
        );
      }
      case "deviation": {
        const tone = heat ? null : deviationTone(row.deviation);
        return heated(
          <span className={cn("font-mono", tone === "destructive" && "text-destructive", tone === "success" && "text-success")}>
            {deviationText(row.deviation)}
          </span>,
        );
      }
      case "overduePct":
        return heated(<span className="font-mono">{percentText(row.overduePct)}</span>);
      case "overdue":
        return <span className={cn("font-mono", row.overdue > 0 && "text-destructive")}>{row.overdue}</span>;
      case "avgDelayDays":
        return <span className="font-mono">{delayText(row.avgDelayDays)}</span>;
      case "nextDelivery":
        return row.nextDelivery ? (
          <span className="truncate" title={row.nextDelivery.title}>
            {row.nextDelivery.title} · <span className="font-mono">{formatDeliveryDate(row.nextDelivery.date)}</span>
          </span>
        ) : (
          "—"
        );
      case "budgetSpentPct":
        return heated(<span className="font-mono">{percentText(row.budgetSpentPct)}</span>);
      default:
        return undefined;
    }
  }

  const mostrarGroup = filterGroups.find((g) => g.id === PORTFOLIO_FILTER_GROUP.mostrar)!;
  const etapaGroup = filterGroups.find((g) => g.id === PORTFOLIO_FILTER_GROUP.etapa)!;
  const miosGroup = filterGroups.find((g) => g.id === PORTFOLIO_FILTER_GROUP.mios)!;
  const pausadosGroup = filterGroups.find((g) => g.id === PORTFOLIO_FILTER_GROUP.pausados)!;

  // FilterBar (sections on): Etapa chips, Solo míos and Incluir pausados as links that keep the URL shareable.
  const hrefFor = (next: PortfolioFilters) => {
    const search = portfolioFiltersSearch(next, new URLSearchParams(searchKey));
    return `${pathname}${search ? `?${search}` : ""}`;
  };
  const filterChips: FiltersBarChip[] = [
    ...etapaGroup.options.map((option) => {
      const etapasNext = effective.etapas.includes(option.value)
        ? effective.etapas.filter((k) => k !== option.value)
        : [...effective.etapas, option.value];
      return {
        key: `etapa-${option.value}`,
        label: option.label,
        count: option.count,
        pressed: effective.etapas.includes(option.value),
        href: hrefFor({ ...filters, etapas: etapasNext }),
        onSelect: () => toggleEtapa(option.value),
      };
    }),
    {
      key: "mios",
      label: miosGroup.options[0]?.label ?? miosGroup.label,
      pressed: filters.mios,
      href: hrefFor({ ...filters, mios: !filters.mios }),
      onSelect: () => toggleFlag("mios"),
    },
    {
      key: "pausados",
      label: pausadosGroup.options[0]?.label ?? pausadosGroup.label,
      pressed: filters.pausados,
      href: hrefFor({ ...filters, pausados: !filters.pausados }),
      onSelect: () => toggleFlag("pausados"),
    },
  ];
  const responsableItems: Record<string, string> = {
    [ALL_RESPONSABLES]: ANALITICO_ALL_RESPONSABLES,
    ...Object.fromEntries(staff.map((person) => [person.id, person.name])),
  };
  const responsableSelect = (
    <Select
      key="responsable"
      items={responsableItems}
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
        <SelectItem value={ALL_RESPONSABLES}>{ANALITICO_ALL_RESPONSABLES}</SelectItem>
        {staff.map((person) => (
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

  const totalShown = visible.length;
  // The etapa bar: the Etapa filter's options (counts over the other filters), the empty ones left out.
  const segments = etapaGroup.options.filter((option) => (option.count ?? 0) > 0);

  const headerActions = (
    <>
      {PROYECTOS_SECCIONES_ENABLED && listed.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" variant="outline" />}>{ANALITICO_COLUMNS_MENU_LABEL}</DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {extraColumns.map((column) => (
              <DropdownMenuCheckboxItem
                key={column.key}
                checked={shownExtra.includes(column.key)}
                onCheckedChange={() => toggleColumn(column.key)}
              >
                {column.label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {listed.length > 0 ? <ExportMenu formats={["csv"] as const} onExport={handleExport} scaleClassName="scale-100" /> : null}
      {canCreateProject ? (
        <Button type="button" onClick={onNewProject}>
          <Plus aria-hidden="true" />
          {ANALITICO_NEW_PROJECT_LABEL}
        </Button>
      ) : null}
    </>
  );

  return (
    <div className="flex flex-col gap-5" data-slot="projects-analitico">
      <PageHeader
        title={PROJECTS_TITLE}
        description={PROYECTOS_SECCIONES_ENABLED ? PROYECTOS_PAGE_DESCRIPTION : PORTFOLIO_ANALITICO_DESCRIPTION}
        actions={headerActions}
      />

      {listed.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title={ANALITICO_EMPTY_TITLE}
          description={canCreateProject ? "Crea el primero para empezar a darle seguimiento." : undefined}
          action={canCreateProject ? { label: ANALITICO_NEW_PROJECT_LABEL, onClick: onNewProject } : undefined}
        />
      ) : (
        <>
          {PROYECTOS_SECCIONES_ENABLED ? (
            <FiltersBar
              chips={filterChips}
              selects={[responsableSelect, mostrarSelect]}
              search={{ value: filters.q, placeholder: ANALITICO_SEARCH_PROJECT_LABEL, onChange: handleSearch }}
            />
          ) : (
          <FilterCard
            groups={[mostrarGroup]}
            onChange={(groupId, value) => {
              if (groupId === PORTFOLIO_FILTER_GROUP.mostrar) update({ ...filters, mostrar: value as PortfolioMostrar });
            }}
            extra={
              <>
                {etapaGroup.options.length > 0 ? (
                  <ToggleGroup group={etapaGroup} selected={effective.etapas} onToggle={toggleEtapa} showLabel />
                ) : null}
                <ToggleGroup
                  group={miosGroup}
                  selected={filters.mios ? ["1"] : []}
                  onToggle={() => update({ ...filters, mios: !filters.mios })}
                  showLabel={false}
                />
                <ToggleGroup
                  group={pausadosGroup}
                  selected={filters.pausados ? ["1"] : []}
                  onToggle={() => update({ ...filters, pausados: !filters.pausados })}
                  showLabel={false}
                />
                <Input
                  type="search"
                  aria-label={ANALITICO_SEARCH_LABEL}
                  placeholder="Buscar"
                  value={filters.q}
                  onChange={(event) => handleSearch(event.target.value)}
                  className="h-8 w-40"
                />
              </>
            }
          />
          )}

          <div className="flex flex-col gap-4">
            <KpiStrip items={kpis} />

            <section aria-label={PROJECTS_BY_ETAPA_TITLE} className="flex flex-col gap-2.5 rounded-xl border bg-card px-4 py-3.5 shadow-[var(--shadow-card)]">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-[13.5px] font-semibold">{PROJECTS_BY_ETAPA_TITLE}</h2>
                <span className="font-mono text-xs text-muted-foreground">
                  {totalShown} {totalShown === 1 ? "proyecto" : "proyectos"}
                </span>
              </div>
              {segments.length > 0 ? (
                <>
                  <div aria-hidden="true" className="flex h-2.5 gap-[3px]">
                    {segments.map((segment) => (
                      <span
                        key={segment.value}
                        className="grow rounded-full"
                        style={{ flex: segment.count, backgroundColor: segment.color }}
                      />
                    ))}
                  </div>
                  <ul aria-label={ETAPA_SEGMENTS_LABEL} className="flex flex-wrap gap-x-1 gap-y-1 text-[12.5px]">
                    {segments.map((segment) => {
                      const pressed = effective.etapas.includes(segment.value);
                      return (
                        <li key={segment.value}>
                          <button
                            type="button"
                            aria-pressed={pressed}
                            data-slot="etapa-segment"
                            onClick={() => toggleEtapa(segment.value)}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                              pressed && "bg-muted",
                            )}
                          >
                            <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: segment.color }} />
                            {segment.label} <b className="font-semibold">{segment.count}</b>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : null}
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-secondary-foreground"
                  disabled={expandingAll}
                  onClick={() => void expandAll(tableRows.map((row) => row.id))}
                >
                  {ANALITICO_EXPAND_ALL}
                </Button>
                <Button type="button" variant="ghost" size="sm" className="text-secondary-foreground" onClick={() => setOpenProjects(new Set())}>
                  {ANALITICO_COLLAPSE_ALL}
                </Button>
              </div>
            </section>

            {groups.length > 0 ? (
              <CellCommitProvider queryKeys={PORTFOLIO_COMMIT_KEYS}>
                <GroupedTable<PortfolioTableRow>
                  toggleAll={false}
                  label={PORTFOLIO_TABLE_LABEL}
                  tableId="proyectos-portafolio"
                  columns={tableColumns}
                  groups={groups}
                  layout="table"
                  footerRow={table.totals}
                  getRowId={(row) => row.id}
                  getRowLabel={(row) => row.name}
                  rowActions={
                    deleteProject.canDelete || PROYECTOS_SECCIONES_ENABLED
                      ? (row) => [...statusActions.rowActions(row.id), ...deleteProject.rowActions({ id: row.id, name: row.name })]
                      : undefined
                  }
                  rowDetail={rowDetail}
                  renderCell={renderCell}
                  isRowNew={(row) => mountedAt - (createdAt.get(row.id) ?? 0) < NEW_ROW_MS}
                  isRowMuted={isRowMuted}
                  sortable={[...PORTFOLIO_SORTABLE_COLUMNS].filter((key) => tableColumns.some((c) => c.key === key))}
                  sort={sort}
                  onSortChange={handleSort}
                />
              </CellCommitProvider>
            ) : (
              <div className="flex flex-col items-center gap-2 rounded-xl border bg-card px-4 py-8 text-center text-[12.5px]">
                <p>{PORTFOLIO_NO_MATCH}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => update(DEFAULT_PORTFOLIO_FILTERS)}>
                  {PORTFOLIO_CLEAR_FILTERS}
                </Button>
              </div>
            )}
            <p className="text-xs text-muted-foreground">{portfolioHeatLegend({ canSeeAdminData })}</p>
            {deleteProject.dialog}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * The Analítico branch of /proyectos; renders its own loading and error
 * states (the page prefetches the read, so the first render has the data).
 */
export function ProjectsAnaliticoLayout({ onNewProject }: ProjectsAnaliticoLayoutProps = {}): ReactNode {
  const router = useRouter();
  const pathname = usePathname() ?? "/proyectos";
  const query = useQuery(proyectosPageOptions());

  function openNew() {
    if (onNewProject) {
      onNewProject();
      return;
    }
    const params = new URLSearchParams(window.location.search);
    params.set(NEW_PROJECT_PARAM, "1");
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  if (query.isPending) return <ProjectsAnaliticoSkeleton />;
  if (query.isError) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title={PROJECTS_TITLE} description={PORTFOLIO_ANALITICO_DESCRIPTION} />
        <ErrorState title={ANALITICO_ERROR_TITLE} onRetry={() => void query.refetch()} />
      </div>
    );
  }
  return <AnaliticoContent data={query.data} onNewProject={openNew} />;
}
