import { infiniteQueryOptions, keepPreviousData, queryOptions, type QueryClient, type QueryKey } from "@tanstack/react-query";

import { getProyectoFichaData, getProyectoHistoryPage } from "@/lib/actions/page-data/proyectos-actions";
import type { ProyectoFichaData } from "@/lib/loaders/proyectos";
import { STALE, qk } from "@/lib/query/keys";
import type { HistoryPage } from "@/lib/repositories/history-repository";
// Cronograma (5c, #961)
import { getProyectoCronogramaData } from "@/lib/actions/page-data/proyectos-actions";
import type { ScheduleViewData } from "@/lib/actions/schedule-actions";
// Archivos and Clientes (5d, #962)
import {
  getProyectoArchivosData,
  getProyectoClientesActivity,
  getProyectoClientesData,
} from "@/lib/actions/page-data/proyectos-actions";
import type { ProyectoArchivosData, ProyectoClientesData } from "@/lib/loaders/proyectos";
import { ARCHIVOS_STALE_MS, seedArchivosCount } from "@/lib/query/options/proyectos-archivos-clientes";
import type { PortalActivityRow } from "@/lib/types/portal";
// List, Resumen and Tareas (5a, #959)
import {
  getProjectCreateStartOptions,
  getProyectoResumenData,
  getProyectoResumenSummary,
  getProyectosPageData,
} from "@/lib/actions/page-data/proyectos-actions";
import type { ProyectosPageData } from "@/lib/loaders/proyectos";
import type { ResumenTareasSummary } from "@/lib/proyectos/resumen-summary";
import type { ProjectCreateStartOptions } from "@/lib/types/core";
import type { ProjectTabShell } from "@/lib/projects/project-tab-shell";
import type { ProjectSummaryInput } from "@/lib/proyectos/project-summary";
// Resumen Analítico quick-add hint (#997)
import { getProyectoAssigneeSuggestion, getProyectoTareasSummary } from "@/lib/actions/page-data/proyectos-actions";
import type { ProyectoTareasSummary } from "@/lib/proyectos/project-tasks-by-fase";
import type { AssigneeSuggestion } from "@/lib/proyectos/assignee-suggestion";
// Delete and restore (#1050)
import { getDeletedProjects, getProjectDeletePreview } from "@/lib/actions/page-data/proyectos-actions";
import type { DeletedProjectRow, ProjectDeletePreview } from "@/lib/types/project-delete";

/**
 * `queryOptions` for the Proyectos screens (Query Migration Phase 5), 30 s
 * stale. The server prefetch calls the loaders under the same keys.
 */

// ── Ficha (5b, #960) ─────────────────────────────────────────────────────────

/**
 * Seeds the keys the ficha payload also answers (`catalog.projectSpaces(id)`
 * and `qk.importData('project', id)`), so the cards that read them make no
 * call and later invalidations stay targeted. The server prefetch calls it
 * too, before dehydrating.
 */
export function seedFichaKeys(client: QueryClient, id: string, data: ProyectoFichaData | null): void {
  if (!data) return;
  client.setQueryData(qk.catalog.projectSpaces(id), data.spaces);
  client.setQueryData(qk.importData("project", id), data.importData);
}

/** `qk.proyectos.tab(id, 'ficha')`: null when the viewer can't see the project. */
export function proyectoFichaOptions(id: string) {
  return queryOptions<ProyectoFichaData | null>({
    queryKey: qk.proyectos.tab(id, "ficha"),
    queryFn: async ({ client }) => {
      const data = await getProyectoFichaData({ id });
      seedFichaKeys(client, id, data);
      return data;
    },
    staleTime: STALE.screen,
  });
}

/**
 * `qk.proyectos.history(id)`: the Bitácora, newest first, 50 events per page;
 * "Ver más" loads the next page.
 */
export function proyectoHistoryOptions(id: string) {
  return infiniteQueryOptions({
    queryKey: qk.proyectos.history(id),
    queryFn: ({ pageParam }: { pageParam: string | null }): Promise<HistoryPage> =>
      getProyectoHistoryPage({ id, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last: HistoryPage) => last.nextCursor,
    staleTime: STALE.screen,
  });
}

// ── Cronograma and Reporte (5c, #961) ────────────────────────────────────────

/**
 * `qk.proyectos.cronograma(id)`: the whole schedule, shared by Cronograma and
 * Reporte (Reporte reuses the cache within the 30 s). `?week=` and `?asOf=`
 * are render-only and never part of the key. Null when the viewer can't see
 * the project or it has no schedule.
 */
export function proyectoCronogramaOptions(id: string) {
  return queryOptions<ScheduleViewData | null>({
    queryKey: qk.proyectos.cronograma(id),
    queryFn: () => getProyectoCronogramaData({ id }),
    staleTime: STALE.screen,
  });
}

// ── Archivos and Clientes (5d, #962) ─────────────────────────────────────────

/**
 * `qk.proyectos.archivos(id, folder)`: one Drive folder (the root when
 * `folder` is null), 3 min stale. `?folder=` changes the key on the client;
 * the root listing also seeds the shell's Archivos count.
 */
export function proyectoArchivosOptions(id: string, folder: string | null) {
  return queryOptions<ProyectoArchivosData>({
    queryKey: qk.proyectos.archivos(id, folder ?? null),
    queryFn: async ({ client }) => {
      const data = await getProyectoArchivosData({ id, folderId: folder ?? null });
      if (!folder) seedArchivosCount(client, id, data);
      return data;
    },
    staleTime: ARCHIVOS_STALE_MS,
  });
}

/** `qk.proyectos.tab(id, 'clientes')`, 30 s stale. Null when the viewer can't see the project. */
export function proyectoClientesOptions(id: string) {
  return queryOptions<ProyectoClientesData | null>({
    queryKey: qk.proyectos.tab(id, "clientes"),
    queryFn: () => getProyectoClientesData({ id }),
    staleTime: STALE.screen,
  });
}

/** `qk.proyectos.clientesActivity(id)`: the last 50 client file events, 30 s stale. */
export function proyectoClientesActivityOptions(id: string) {
  return queryOptions<PortalActivityRow[] | null>({
    queryKey: qk.proyectos.clientesActivity(id),
    queryFn: () => getProyectoClientesActivity({ id }),
    staleTime: STALE.screen,
  });
}

// ── List, Resumen and Tareas (5a, #959) ──────────────────────────────────────

/** `qk.proyectos.list()`: the `/proyectos` portfolio, 30 s stale. `?q=` filters on the client, never in the key. */
export function proyectosPageOptions() {
  return queryOptions<ProyectosPageData>({
    queryKey: qk.proyectos.list(),
    queryFn: () => getProyectosPageData({}),
    staleTime: STALE.screen,
  });
}

/** The create dialog's "Etapa inicial" options (#1034); the dialog enables it while open. Catalog data, 5 min stale. */
export function projectCreateStartOptions() {
  return queryOptions<ProjectCreateStartOptions | null>({
    queryKey: qk.proyectos.createStart(),
    queryFn: () => getProjectCreateStartOptions({}),
    staleTime: STALE.catalog,
  });
}

/**
 * Writes the Resumen's root Drive listing count into the cached shell
 * (`counts.archivos`), as the Archivos root listing does: the shell itself
 * never lists Drive. The Resumen query function and the server prefetch
 * (before dehydrating) both call it.
 */
export function seedResumenArchivosCount(client: QueryClient, id: string, data: ProjectSummaryInput | null | undefined): void {
  const archivos = data?.files?.length;
  if (archivos === undefined) return;
  client.setQueryData<ProjectTabShell | null>(qk.proyectos.shell(id), (shell) =>
    shell ? { ...shell, counts: { ...shell.counts, archivos } } : shell,
  );
}

/** `qk.proyectos.resumen(id)`, 30 s stale. Null when the viewer can't see the project. */
export function proyectoResumenOptions(id: string) {
  return queryOptions<ProjectSummaryInput | null>({
    queryKey: qk.proyectos.resumen(id),
    queryFn: async ({ client }) => {
      const data = await getProyectoResumenData({ id });
      seedResumenArchivosCount(client, id, data);
      return data;
    },
    staleTime: STALE.screen,
  });
}

/**
 * The Resumen's task numbers (`qk.proyectos.resumenSummary(id)`, #1051):
 * KPIs, etapas and fases, team load and "Lo que sigue" as server
 * aggregates, prefetched by the page; the "Tareas por etapa" rows are
 * `qk.tareas.list` pages. 30 s stale. Null when the viewer can't see the project.
 */
export function proyectoResumenSummaryOptions(id: string) {
  return queryOptions<ResumenTareasSummary | null>({
    queryKey: qk.proyectos.resumenSummary(id),
    queryFn: () => getProyectoResumenSummary({ id }),
    staleTime: STALE.screen,
  });
}

/**
 * The project Tareas tab's counts (`qk.proyectos.tareasSummary(id, f)`,
 * #1051): groups and progress, chip counts and Responsable options for the
 * Responsable and search filters. 30 s stale; the previous counts stay while
 * the next load. The rows are `qk.tareas.list` pages.
 */
export function proyectoTareasSummaryOptions(id: string, f: { responsable: string | null; q: string }) {
  return queryOptions<ProyectoTareasSummary | null>({
    queryKey: qk.proyectos.tareasSummary(id, f),
    queryFn: () => getProyectoTareasSummary({ id, ...f }),
    staleTime: STALE.screen,
    placeholderData: keepPreviousData,
  });
}

// ── Resumen Analítico quick-add hint (#997) ──────────────────────────────────

/**
 * `qk.proyectos.assigneeSuggestion(id, phaseId, staffId)`: read on demand
 * when the quick-add's responsable is at 90 % load or more; 30 s stale.
 */
export function proyectoAssigneeSuggestionOptions(id: string, phaseId: string, staffId: string) {
  return queryOptions<AssigneeSuggestion>({
    queryKey: qk.proyectos.assigneeSuggestion(id, phaseId, staffId),
    queryFn: () => getProyectoAssigneeSuggestion({ id, phaseId, staffId }),
    staleTime: STALE.screen,
  });
}

// ── Delete and restore (#1050) ───────────────────────────────────────────────

/** The delete dialog's counts (`qk.proyectos.deletePreview(id)`), fetched when the dialog opens; always fresh. */
export function projectDeletePreviewOptions(id: string) {
  return queryOptions<ProjectDeletePreview | null>({
    queryKey: qk.proyectos.deletePreview(id),
    queryFn: () => getProjectDeletePreview(id),
    staleTime: 0,
  });
}

/** The admin "Proyectos eliminados" list (`qk.proyectos.deleted()`), 30 s stale. */
export function deletedProjectsOptions() {
  return queryOptions<DeletedProjectRow[]>({
    queryKey: qk.proyectos.deleted(),
    queryFn: () => getDeletedProjects(),
    staleTime: STALE.screen,
  });
}

/**
 * What a project delete or restore changes (#1050): every Proyectos read
 * (list, the project's tabs, "Proyectos eliminados"), the project pickers,
 * Tareas, Inicio, Mi espacio and the shell badges.
 */
export function projectDeleteInvalidations(): QueryKey[] {
  return [
    qk.proyectos.all,
    qk.catalog.projectOptions(),
    qk.tareas.all,
    qk.inicio(),
    qk.me.tasks(),
    qk.me.today(),
    qk.shell.badges(),
    qk.shell.projects(),
  ];
}

// ── Proyectos v2 (#1197): sections, trend, Prospectos, Terminados and Fotos de obra ─────────────
import {
  getProspectosPage,
  getProyectoFotos,
  getProyectosCounts,
  getProyectosTrend,
  getTerminadosPage,
} from "@/lib/actions/page-data/proyectos-v2-actions";
import type {
  PortfolioTrend,
  ProspectosFilters,
  ProspectosPageData,
  ProyectoFotosData,
  SectionCounts,
  TerminadosFilters,
  TerminadosPageData,
} from "@/lib/types/proyectos-v2";

/** The count of each section tab; a separate cached query, prefetched on hover or focus. */
export function proyectosCountsOptions() {
  return queryOptions<SectionCounts>({
    queryKey: qk.proyectos.counts(),
    queryFn: () => getProyectosCounts({}),
    staleTime: STALE.screen,
  });
}

/** The portfolio trend card (admin data; empty for anyone else). */
export function proyectosTrendOptions() {
  return queryOptions<PortfolioTrend>({
    queryKey: qk.proyectos.trend(),
    queryFn: () => getProyectosTrend({}),
    staleTime: STALE.screen,
  });
}

/** The Prospectos rows and KPIs; empty without `canManageProspects`. */
export function prospectosOptions(f: ProspectosFilters) {
  return queryOptions<ProspectosPageData>({
    queryKey: qk.proyectos.prospectos(f),
    queryFn: () => getProspectosPage(f),
    staleTime: STALE.screen,
    placeholderData: keepPreviousData,
  });
}

/** The Terminados rows (cancelled ones with `incluirCancelados`). */
export function terminadosOptions(f: TerminadosFilters) {
  return queryOptions<TerminadosPageData>({
    queryKey: qk.proyectos.terminados(f),
    queryFn: () => getTerminadosPage(f),
    staleTime: STALE.screen,
    placeholderData: keepPreviousData,
  });
}

/** The Fotos de obra of a project (the carousel and the Archivos gallery). */
export function proyectoFotosOptions(id: string) {
  return queryOptions<ProyectoFotosData>({
    queryKey: qk.proyectos.fotos(id),
    queryFn: () => getProyectoFotos({ id }),
    staleTime: STALE.screen,
  });
}
