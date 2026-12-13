import "server-only";

import type { TareasPageKeyInput } from "@/lib/query/keys";
import {
  TAREAS_BOARD_PER_COLUMN,
  TAREAS_LIST_PAGE_SIZE,
  emptyBoardColumns,
  type TareasBoardColumn,
  type TareasBoardData,
  type TareasFacets,
  type TareasPageData,
  type TareasRowsPage,
  type TaskListPageInput,
  type TareasStaffOption,
} from "@/lib/tareas/page-data";
import type { TaskKind, TaskStatusOption, ViewerScope, WorkflowRef } from "@/lib/types/core";

import { loadCatalogProjectSpaces, loadCatalogTaskStatuses, loadCatalogWorkflows } from "@/lib/loaders/catalog";
import * as projectsRepository from "@/lib/repositories/projects-repository";
import * as importRepository from "@/lib/repositories/import-repository";
import * as taskSheetRepository from "@/lib/repositories/task-sheet-repository";
import * as taskDependenciesRepository from "@/lib/repositories/task-dependencies-repository";
import type { TaskCellCatalogsData, TaskSheetData } from "@/lib/types/task-sheet";

import { and, asc, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { positionPhases, positions, staff, staffPositions, workflowPhases } from "@/lib/db/schema";
import { FLOW_ERROR, flowError, flowErrorCode } from "@/lib/project-flow/errors";
import { etapaBoard } from "@/lib/project-flow/readiness";
import type { StartSlotCandidate, TareasStartSlotData } from "@/lib/types/tareas-start-slot";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { resolveActivitiesCapabilities, resolveProjectsCapabilities, resolveWorkflowsCapabilities } from "@/lib/auth/permissions";
import { scopeTaskDto, viewerScopeOf } from "@/lib/auth/viewer-scope";
import type { TareasListFilters } from "@/lib/query/keys";
import * as tasksRepository from "@/lib/repositories/tasks-repository";
import * as workflowsRepository from "@/lib/repositories/workflows-repository";
import type { TaskFilters, TaskListRow, TaskRef } from "@/lib/types/core";
import { esencialResponsable } from "@/lib/tareas/query";
import { TAREAS_FIRST_PAGES_MAX } from "@/lib/tareas/page-input";
import { EMPTY_TAREAS_SUMMARY, SIN_ETAPA_KEY, tareasGroupFilters, type TareasSummary } from "@/lib/tareas/summary";
import {
  currentTaskStatus,
  inMemoryCounter,
  isoDateRange,
  localDayOf,
  shiftIsoDate,
  statusResolver,
  taskDayState,
} from "@/lib/dashboard/inicio";
import { TASK_TREND_TIME_ZONE, localIsoDate } from "@/lib/dashboard/task-trend";
import { dailySeries, deltaTone, formatSignedDelta, kpiFromDaily, type DailyPoint } from "@/lib/metrics/series";
import * as inicioRepository from "@/lib/repositories/inicio-repository";
import type { TareasTrend, TareasTrendKey } from "@/lib/tareas/page-data";
import { sortListaTasks } from "@/components/tareas/lista-table";
import { todayInAppTimeZone } from "@/lib/project-flow/admin-tasks";
import {
  TAREAS_BY_PROJECT_LIMIT,
  listItemOfRow,
  type TareasByProject,
  type TareasProjectGroup,
} from "@/lib/tareas/page-data";

// ── Start slot (Query Migration 4d, #958) ────────────────────────────────────

/**
 * Active staff `{id,name,suggested}` for the Iniciar etapa sheet, in one
 * query: `suggested` when a live puesto of theirs covers an active fase of the
 * etapa. Same rows and order as `fetchAssignableStaffAction(workflowId)`
 * (suggested first, then by nombre), without the full `Staff` row.
 */
export async function loadStartSlotCandidates(workflowId: string): Promise<StartSlotCandidate[]> {
  const coversEtapa = db
    .select({ one: sql`1` })
    .from(staffPositions)
    .innerJoin(positions, eq(positions.id, staffPositions.positionId))
    .innerJoin(positionPhases, eq(positionPhases.positionId, positions.id))
    .innerJoin(workflowPhases, eq(workflowPhases.id, positionPhases.phaseId))
    .where(
      and(
        eq(staffPositions.staffId, staff.id),
        eq(workflowPhases.workflowId, workflowId),
        eq(workflowPhases.active, true),
        isNull(positions.deletedAt),
        eq(positions.active, true),
      ),
    );
  const rows = await db
    .select({
      id: staff.id,
      name: staff.name,
      lastName: staff.lastName,
      suggested: sql<boolean>`exists (${coversEtapa})`.mapWith(Boolean),
    })
    .from(staff)
    .where(and(isNull(staff.deletedAt), eq(staff.active, true)))
    .orderBy(sql`${staff.sortOrder} is null`, asc(staff.sortOrder), asc(staff.name));
  return rows
    .sort((a, b) => Number(b.suggested) - Number(a.suggested) || a.name.localeCompare(b.name))
    .map((r) => ({ id: r.id, name: [r.name, r.lastName].filter(Boolean).join(" "), suggested: r.suggested }));
}

/**
 * `tareas.startSlot(etapaId)` loader: `(user, input) => data`.
 * `getTareasStartSlotData` calls it after the session check and parsing; a
 * server prefetch calls it directly. FORBIDDEN without the Tareas capability
 * (`canViewActivities`); null when the etapa is missing or inactive. The
 * board and the candidates load in parallel (≤ 5 statements together).
 * Read-only.
 */
export async function loadTareasStartSlot(
  user: AuthenticatedUser,
  input: { etapaId: string },
): Promise<TareasStartSlotData | null> {
  const caps = resolveActivitiesCapabilities(user);
  if (!caps.canViewActivities) throw flowError(FLOW_ERROR.FORBIDDEN, "tareas");
  const [board, candidates] = await Promise.all([
    etapaBoard(db, input.etapaId, viewerScopeOf(user)).catch((err: unknown) => {
      if (flowErrorCode(err) === FLOW_ERROR.NOT_FOUND) return null;
      throw err;
    }),
    loadStartSlotCandidates(input.etapaId),
  ]);
  if (!board) return null;
  return { board, candidates, canStart: caps.canCreateActivity };
}

// ── TaskSheet (Query Migration 4b, #956) ─────────────────────────────────────

/**
 * `tasks.detail(id)` loader (`getTaskSheetData`): the task and the catalogs
 * its sheet needs, in one parallel database round (#1315): the detail, the
 * assignable staff and espacios (read by task id), the subtasks, the
 * dependencies and the monday import data run together, and the parts the
 * viewer can't see are dropped afterwards. `skip` leaves out the estatus
 * and etapa catalogs the client already holds (fresh in its cache).
 * FORBIDDEN without the Tareas capability. Null when the viewer can't see the
 * task: missing or deleted, in a deleted project, an admin task for a
 * non-admin, or no `canViewProjects`. Admin fields are stripped here
 * (`scopeTaskDto`): the client name reaches administrators only. `assignable`
 * is `{id,name,suggested}`, never `Staff`; an admin task gets no espacios.
 */
export async function loadTaskSheet(
  user: AuthenticatedUser,
  input: { id: string; skip?: ("statuses" | "workflows")[] },
): Promise<TaskSheetData | null> {
  if (!resolveActivitiesCapabilities(user).canViewActivities) throw new Error("FORBIDDEN: tareas");
  if (!resolveProjectsCapabilities(user).canViewProjects) return null;
  const viewer = viewerScopeOf(user);
  const skip = new Set(input.skip ?? []);
  const [detail, statuses, workflows, assignable, spaces, subtasks, dependencies, importData] = await Promise.all([
    taskSheetRepository.getTaskSheetDetail(input.id),
    skip.has("statuses") ? Promise.resolve(undefined) : loadCatalogTaskStatuses(user),
    skip.has("workflows") ? Promise.resolve(undefined) : loadCatalogWorkflows(),
    taskSheetRepository.listAssignableStaffOptionsForTask(input.id),
    taskSheetRepository.listProjectSpacesWithCountsForTask(input.id),
    tasksRepository.listSubtasks(input.id, viewer),
    taskDependenciesRepository.listTaskDependencies(input.id, viewer),
    // The "Datos de monday" panel rides along: no second request after the sheet opens.
    importRepository.getImportData("task", input.id),
  ]);
  if (!detail) return null;
  if (detail.task.kind === "admin" && !viewer.isAdmin) return null;
  const task = scopeTaskDto(detail.task, viewer);
  return {
    task,
    ...(statuses ? { statuses } : {}),
    ...(workflows ? { workflows } : {}),
    assignable: assignable.map(({ id, name, suggested }) => ({ id, name, suggested })),
    spaces: task.kind === "admin" ? [] : spaces,
    phases: detail.phases,
    subtasks,
    dependencies,
    importData,
  };
}

/**
 * `getTaskCellCatalogs` loader (#1306): the estatus catalog, the active fases
 * of each etapa and the espacios of each project, read in parallel in one
 * request. Fases need `canViewWorkflows` (else empty, like
 * `fetchWorkflowAction`); espacios follow `loadCatalogProjectSpaces`.
 */
export async function loadTaskCellCatalogs(
  user: AuthenticatedUser,
  input: { workflowIds: string[]; projectIds: string[] },
): Promise<TaskCellCatalogsData> {
  if (!resolveActivitiesCapabilities(user).canViewActivities) throw new Error("FORBIDDEN: tareas");
  const canViewWorkflows = resolveWorkflowsCapabilities(user).canViewWorkflows;
  const workflowIds = [...new Set(input.workflowIds)];
  const projectIds = [...new Set(input.projectIds)];
  const [statuses, workflows, spaces] = await Promise.all([
    loadCatalogTaskStatuses(user),
    Promise.all(workflowIds.map((id) => (canViewWorkflows ? workflowsRepository.getWorkflow(id) : Promise.resolve(null)))),
    Promise.all(projectIds.map((projectId) => loadCatalogProjectSpaces(user, { projectId }))),
  ]);
  return {
    statuses,
    phases: Object.fromEntries(
      workflowIds.map((id, i) => [
        id,
        (workflows[i]?.phases ?? [])
          .filter((p) => p.active)
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map(({ id: phaseId, name, sortOrder }) => ({ id: phaseId, name, sortOrder })),
      ]),
    ),
    spaces: Object.fromEntries(projectIds.map((id, i) => [id, spaces[i]])),
  };
}

/**
 * `tasks.options(projectId, q)` loader (`searchProjectTasksAction`): the
 * dependency picker's rows, at most `limit` (20 by default). FORBIDDEN
 * without the Tareas capability or when the viewer can't see the project
 * (no `canViewProjects`, or the project is missing or deleted). Never admin
 * tasks.
 */
export async function searchProjectTasks(
  user: AuthenticatedUser,
  input: { projectId: string; q: string; limit?: number; excludeId?: string },
): Promise<TaskRef[]> {
  if (!resolveActivitiesCapabilities(user).canViewActivities) throw new Error("FORBIDDEN: tareas");
  if (!resolveProjectsCapabilities(user).canViewProjects) throw new Error("FORBIDDEN: project");
  if (!(await projectsRepository.projectExists(input.projectId))) throw new Error("FORBIDDEN: project");
  return taskSheetRepository.searchProjectTasks(input.projectId, input.q, input.limit ?? 20, input.excludeId);
}

// ── Lista y Tablero (Query Migration 4a, #955) ───────────────────────────────

function requireTareasView(user: AuthenticatedUser): void {
  if (!resolveActivitiesCapabilities(user).canViewActivities) throw new Error("FORBIDDEN: tareas");
}

const ALL_KINDS_FOR_ADMIN: TaskKind[] = ["workflow", "usuario", "admin"];

/** Live etapas with a key, by `sortOrder` (`listEtapas` without the action round trip). */
async function loadTareasEtapas(): Promise<WorkflowRef[]> {
  return (await workflowsRepository.listEtapasNav()).filter((t) => t.key.trim() !== "");
}

/**
 * The filters every view shares minus etapa and proyecto (they feed the chip
 * counts and the Proyecto options). "Responsable: Yo" is Mis tareas: the
 * viewer's own tasks, an administrator's own admin tasks included
 * (`fetchMyTasksAction`); everyone else never gets admin tasks (the default kinds).
 */
function tareasBaseFilters(user: AuthenticatedUser, viewer: ViewerScope, filters: TareasListFilters): TaskFilters {
  const out: TaskFilters = {};
  // Top-level tasks only, a matching subtask bringing its parent (#1047); `topLevelOnly: false` lists subtasks as rows.
  if (filters.topLevelOnly !== false) out.topLevelOnly = true;
  if (filters.q) out.search = filters.q;
  if (filters.estado) out.status = filters.estado;
  // "Incluir apoyo" (#1038, on by default): the person as Responsable or apoyo; off, as Responsable only.
  // "sin" (#1051): the tasks without a Responsable.
  if (filters.responsable === "sin") out.unassigned = true;
  const person =
    filters.responsable === "yo"
      ? user.member.id
      : filters.responsable !== "todos" && filters.responsable !== "sin"
        ? filters.responsable
        : null;
  if (person) {
    if (filters.apoyo === false) out.managerId = person;
    else out.involvesStaffId = person;
  }
  if ((filters.responsable === "yo" || filters.incluirAdmin) && viewer.isAdmin) out.kind = ALL_KINDS_FOR_ADMIN;
  if (filters.mostrar && filters.mostrar !== "todas") out.mostrar = filters.mostrar;
  return out;
}

/** Every filter applied; null when the etapa key matches no live etapa (the view loads nothing). */
function tareasViewFilters(
  user: AuthenticatedUser,
  viewer: ViewerScope,
  filters: TareasListFilters,
  etapas: WorkflowRef[],
): TaskFilters | null {
  const out = tareasBaseFilters(user, viewer, filters);
  if (filters.etapa === SIN_ETAPA_KEY) {
    out.withoutWorkflow = true;
  } else if (filters.etapa) {
    const etapa = etapas.find((t) => t.key === filters.etapa);
    if (!etapa) return null;
    out.workflowId = etapa.id;
  }
  if (filters.proyecto) out.projectId = filters.proyecto;
  if (filters.proyectos && filters.proyectos.length > 0) out.projectIds = filters.proyectos;
  return out;
}

/** Active staff `{id,name}` (nombre + apellido) for the Responsable filter, in one query. */
async function loadTareasStaffOptions(): Promise<TareasStaffOption[]> {
  const rows = await db
    .select({ id: staff.id, name: staff.name, lastName: staff.lastName })
    .from(staff)
    .where(and(isNull(staff.deletedAt), eq(staff.active, true)))
    .orderBy(asc(staff.name));
  return rows.map((r) => ({ id: r.id, name: [r.name, r.lastName].filter(Boolean).join(" ").trim() }));
}

/** The status catalog for the board's custom columns; a failed read only drops the empty custom columns. */
async function loadBoardStatuses(user: AuthenticatedUser): Promise<TaskStatusOption[]> {
  try {
    return await loadCatalogTaskStatuses(user);
  } catch (err) {
    console.error("[tareas] statuses", err);
    return [];
  }
}

function boardWithCatalog(
  columns: Record<string, TareasBoardColumn>,
  statuses: TaskStatusOption[],
): TareasBoardData {
  return { columns: { ...emptyBoardColumns(statuses), ...columns }, statuses };
}

/** The facets of the filters for the viewer (`qk.tareas.facets(f)`). */
async function tareasFacets(
  user: AuthenticatedUser,
  viewer: ViewerScope,
  filters: TareasListFilters,
): Promise<TareasFacets> {
  return tasksRepository.taskFacets(tareasBaseFilters(user, viewer, filters), viewer, {
    workflowKey: filters.etapa,
    projectId: filters.proyecto,
    ...(filters.proyectos && filters.proyectos.length > 0 ? { projectIds: filters.proyectos } : {}),
  });
}

/** `qk.tareas.facets(f)` loader. FORBIDDEN without the Tareas capability. */
export async function loadTareasFacets(user: AuthenticatedUser, input: { filters: TareasListFilters }): Promise<TareasFacets> {
  requireTareasView(user);
  return tareasFacets(user, viewerScopeOf(user), input.filters);
}

async function tareasBoard(
  user: AuthenticatedUser,
  viewer: ViewerScope,
  filters: TaskFilters | null,
): Promise<TareasBoardData> {
  const [statuses, columns] = await Promise.all([
    loadBoardStatuses(user),
    filters
      ? tasksRepository.listBoardColumns(filters, viewer, TAREAS_BOARD_PER_COLUMN)
      : Promise.resolve<Record<string, TareasBoardColumn>>({}),
  ]);
  return boardWithCatalog(columns, statuses);
}

/** `qk.tareas.board(f)` loader: every column of the catalog, the first rows of each. FORBIDDEN without Tareas. */
export async function loadTareasBoard(user: AuthenticatedUser, input: { filters: TareasListFilters }): Promise<TareasBoardData> {
  requireTareasView(user);
  const viewer = viewerScopeOf(user);
  const filters = tareasViewFilters(user, viewer, input.filters, await loadTareasEtapas());
  return tareasBoard(user, viewer, filters);
}

const EMPTY_PAGE: TareasRowsPage = { rows: [], nextCursor: null, total: 0 };

/** `qk.tareas.list(f)` page loader (`useInfiniteQuery`, the cursor is the page param). FORBIDDEN without Tareas. */
export async function loadTareasListPage(
  user: AuthenticatedUser,
  input: TaskListPageInput,
): Promise<TareasRowsPage> {
  requireTareasView(user);
  const viewer = viewerScopeOf(user);
  const filters = tareasViewFilters(user, viewer, input.filters, await loadTareasEtapas());
  if (!filters) return EMPTY_PAGE;
  return tasksRepository.listTasksPage(filters, viewer, {
    cursor: input.cursor,
    limit: input.limit ?? TAREAS_LIST_PAGE_SIZE,
    ...(input.orderBy ? { orderBy: input.orderBy } : {}),
    ...(input.orderDir ? { orderDir: input.orderDir } : {}),
  });
}

/**
 * The first page of several task lists in one request (#1051): "Expandir
 * todo" in Proyectos · Analítico seeds every project's `qk.tareas.list(f)`
 * with it instead of one request per project. The etapas are read once.
 * FORBIDDEN without the Tareas capability.
 */
export async function loadTareasListFirstPages(
  user: AuthenticatedUser,
  input: { lists: TareasListFilters[] },
): Promise<TareasRowsPage[]> {
  requireTareasView(user);
  const viewer = viewerScopeOf(user);
  const etapas = await loadTareasEtapas();
  return Promise.all(
    input.lists.slice(0, TAREAS_FIRST_PAGES_MAX).map((f) => {
      const filters = tareasViewFilters(user, viewer, f, etapas);
      if (!filters) return EMPTY_PAGE;
      return tasksRepository.listTasksPage(filters, viewer, {
        cursor: null,
        limit: TAREAS_LIST_PAGE_SIZE,
        ...(f.orderBy ? { orderBy: f.orderBy } : {}),
        ...(f.orderDir ? { orderDir: f.orderDir } : {}),
      });
    }),
  );
}

/**
 * `qk.tasks.children(parentId)` loader (#1047/#1048): the parent's subtasks
 * as table rows; `[]` for a parent the viewer can't see. FORBIDDEN without Tareas.
 */
export async function loadTaskChildren(user: AuthenticatedUser, parentId: string): Promise<TaskListRow[]> {
  requireTareasView(user);
  const viewer = viewerScopeOf(user);
  const byParent = await tasksRepository.listTaskChildren([parentId], viewer);
  return byParent.get(parentId) ?? [];
}

/**
 * Several parents' subtasks in one read ("Expandir subtareas", #1048): one
 * `listTaskChildren` statement, seeded into each `qk.tasks.children(id)`.
 * FORBIDDEN without Tareas.
 */
export async function loadTaskChildrenBatch(
  user: AuthenticatedUser,
  parentIds: string[],
): Promise<Record<string, TaskListRow[]>> {
  requireTareasView(user);
  if (parentIds.length === 0) return {};
  const viewer = viewerScopeOf(user);
  const byParent = await tasksRepository.listTaskChildren(parentIds, viewer);
  return Object.fromEntries(parentIds.map((id) => [id, byParent.get(id) ?? []]));
}

/** `qk.tareas.board(f, columnId)` loader: the rows of one column after the cursor. FORBIDDEN without Tareas. */
export async function loadTareasBoardColumn(
  user: AuthenticatedUser,
  input: { filters: TareasListFilters; columnId: string; cursor: string | null },
): Promise<TareasBoardColumn> {
  requireTareasView(user);
  const viewer = viewerScopeOf(user);
  const filters = tareasViewFilters(user, viewer, input.filters, await loadTareasEtapas());
  if (!filters) return { rows: [], total: 0, nextCursor: null };
  return tasksRepository.listTasksPage(
    { ...filters, archived: false },
    viewer,
    { cursor: input.cursor, limit: TAREAS_BOARD_PER_COLUMN, columnKey: input.columnId },
  );
}

// ── Analítico (Estilos, #988) ────────────────────────────────────────────────

/** Expanded etapa groups whose first page the Analítico bundle seeds. */
export const TAREAS_ANALITICO_SEEDED_GROUPS = 3;

/**
 * `qk.tareas.summary(f)` loader (`getTareasSummary`): the Analítico counts
 * over every task the filters match, per project and etapa, per project and
 * in total, plus the same filters without `mostrar`. One grouping-sets
 * statement (and one more with `mostrar`). Overdue is
 * `coalesce(commitment, delivery)` before today in America/Mexico_City.
 * `ViewerScope` applies as for the rows (admin tasks only in an
 * administrator's "Responsable: Yo"). FORBIDDEN without Tareas.
 */
export async function loadTareasSummary(
  user: AuthenticatedUser,
  input: { filters: TareasListFilters },
  now: Date = new Date(),
): Promise<TareasSummary> {
  requireTareasView(user);
  const viewer = viewerScopeOf(user);
  const filters = tareasViewFilters(user, viewer, input.filters, await loadTareasEtapas());
  if (!filters) return EMPTY_TAREAS_SUMMARY;
  return tasksRepository.taskSummary(filters, viewer, todayInAppTimeZone(now));
}

/**
 * The Analítico part of the page bundle: the summary, then the first page
 * ("retraso" order) of the first `TAREAS_ANALITICO_SEEDED_GROUPS` etapa
 * groups in display order (every group starts expanded).
 */
async function analiticoBundle(
  user: AuthenticatedUser,
  viewer: ViewerScope,
  filters: TareasListFilters,
  viewFilters: TaskFilters | null,
  etapas: WorkflowRef[],
): Promise<{ summary: TareasSummary; groups: { filters: TareasListFilters; page: TareasRowsPage }[] }> {
  if (!viewFilters) return { summary: EMPTY_TAREAS_SUMMARY, groups: [] };
  const today = todayInAppTimeZone();
  const summary = await tasksRepository.taskSummary(viewFilters, viewer, today);
  const first = summary.projects
    .flatMap((p) => p.etapas.map((t) => ({ projectId: p.project.id, etapa: t.etapa })))
    .slice(0, TAREAS_ANALITICO_SEEDED_GROUPS);
  const groups = await Promise.all(
    first.map(async ({ projectId, etapa }) => {
      const groupFilters = tareasGroupFilters(filters, projectId, etapa.key);
      const repoFilters = tareasViewFilters(user, viewer, groupFilters, etapas);
      const page = repoFilters
        ? await tasksRepository.listTasksPage({ ...repoFilters, today }, viewer, {
            cursor: null,
            limit: TAREAS_LIST_PAGE_SIZE,
            orderBy: "retraso",
          })
        : EMPTY_PAGE;
      return { filters: groupFilters, page };
    }),
  );
  return { summary, groups };
}

/**
 * `qk.tareas.page(q)` loader: `(user, input) => data`. `getTareasPageData`
 * calls it after the session check and parsing; the `/tareas` page prefetches
 * through it directly. FORBIDDEN without the Tareas capability.
 *
 * One call per layout (the resolved style), in ≤ 6 statements (7 for
 * Analítico): the etapas, then at once the staff options, the facets and
 * every board column plus the status catalog (Visual), the cards per project
 * (Esencial) or the summary and the first page of the first 3 etapa groups
 * (Analítico). Rows are slim (`TaskListRow`), scoped by the
 * repository: admin tasks only in an administrator's "Responsable: Yo",
 * client names only for administrators. Staff are `{id,name}`.
 */
export async function loadTareasPage(
  user: AuthenticatedUser,
  input: Pick<TareasPageKeyInput, "estilo"> & TareasListFilters,
): Promise<TareasPageData> {
  requireTareasView(user);
  const viewer = viewerScopeOf(user);
  const filters: TareasListFilters = {
    etapa: input.etapa,
    proyecto: input.proyecto,
    // Esencial reads a missing responsable as "yo" (Solo mías on by default).
    responsable: input.estilo === "esencial" ? esencialResponsable(input.responsable) : input.responsable,
    estado: input.estado,
    q: input.q,
    ...(input.mostrar && input.mostrar !== "todas" ? { mostrar: input.mostrar } : {}),
    ...(input.proyectos && input.proyectos.length > 0 ? { proyectos: input.proyectos } : {}),
    ...(input.apoyo === false ? { apoyo: false as const } : {}),
  };
  const etapas = await loadTareasEtapas();
  const viewFilters = tareasViewFilters(user, viewer, filters, etapas);
  const [staffOptions, facets, analitico, board, byProject] = await Promise.all([
    loadTareasStaffOptions(),
    tareasFacets(user, viewer, filters),
    input.estilo === "analitico" ? analiticoBundle(user, viewer, filters, viewFilters, etapas) : Promise.resolve(undefined),
    input.estilo === "visual" ? tareasBoard(user, viewer, viewFilters) : Promise.resolve(undefined),
    input.estilo === "esencial" ? loadTareasByProject(user, { filters }) : Promise.resolve(undefined),
  ]);
  const data: TareasPageData = { facets, etapas, staff: staffOptions };
  if (analitico) {
    data.summary = analitico.summary;
    data.groups = analitico.groups;
  }
  if (board) data.board = board;
  if (byProject) data.byProject = byProject;
  return data;
}

// ── Visual summary (Estilos, #986) ───────────────────────────────────────────

/** Days of status history the trend reads: this week and the same span last week. */
const TREND_DAYS = 14;

/** Monday of the week that holds the ISO date `day`. */
function mondayOf(day: string): string {
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return shiftIsoDate(day, -weekday);
}

/** "1 persona trabajando", "5 personas trabajando". */
export function activeAssigneesCaption(n: number): string {
  return `${n.toLocaleString("es-MX")} ${n === 1 ? "persona trabajando" : "personas trabajando"}`;
}

type TrendKpi = TareasTrend["kpis"][number];

function trendKpi(
  key: TareasTrendKey,
  label: string,
  daily: DailyPoint[],
  delta: { change: number; goodWhen: "up" | "down"; suffix: string } | null,
  value?: number,
): TrendKpi {
  const base = kpiFromDaily(key, label, daily, { goodWhen: delta?.goodWhen ?? "up" });
  const kpi: TrendKpi = { key, label, value: value ?? base.value, series7: base.series7 };
  if (delta) {
    const tone = deltaTone(delta.change, delta.goodWhen);
    kpi.delta = {
      value: delta.change,
      good: tone !== "bad",
      caption: delta.suffix,
      label: `${formatSignedDelta(delta.change)} ${delta.suffix}`,
      tone,
    };
  }
  return kpi;
}

/** The trend of a filter that matches nothing (an unknown etapa key): no tiles, an empty week. */
function emptyTrend(monday: string): TareasTrend {
  const sunday = shiftIsoDate(monday, 6);
  const days = isoDateRange(monday, sunday).map((date) => ({ date, due: 0, etapaKey: null }));
  return { kpis: [], activeAssignees: 0, week: { from: monday, to: sunday, total: 0, days } };
}

/**
 * `qk.tareas.trend(f)` loader (`getTareasTrend`): the Tareas Visual summary
 * over the same tasks as the board (every URL filter, `ViewerScope`, admin
 * tasks only where the board shows them). FORBIDDEN without Tareas.
 *
 * - Abiertas, Vencidas, En proceso: the count at the end of each of the last
 *   7 days, from the rows as they are now plus their status history
 *   (`taskDayState`); Abiertas and Vencidas compare today with the end of the
 *   day before Monday.
 * - Completadas: tasks moved to completado per day; the value is Monday to
 *   today, compared with the same span last week.
 * - `activeAssignees`: distinct responsables of the tasks en proceso.
 * - `week`: open tasks due per day, Monday to Sunday, with the dominant etapa.
 */
export async function loadTareasTrend(
  user: AuthenticatedUser,
  input: { filters: TareasListFilters },
  now: Date = new Date(),
): Promise<TareasTrend> {
  requireTareasView(user);
  const viewer = viewerScopeOf(user);
  const tz = TASK_TREND_TIME_ZONE;
  const today = localIsoDate(now, tz);
  const monday = mondayOf(today);
  const sunday = shiftIsoDate(monday, 6);
  const filters = tareasViewFilters(user, viewer, input.filters, await loadTareasEtapas());
  if (!filters) return emptyTrend(monday);

  const firstDay = shiftIsoDate(today, -(TREND_DAYS - 1));
  // Status changes since a day before the first day (a margin for the UTC offset).
  const historySince = new Date(Date.parse(`${shiftIsoDate(firstDay, -1)}T00:00:00Z`));
  const [rows, events, dueDays] = await Promise.all([
    tasksRepository.listTaskRows({ ...filters, archived: false }, viewer),
    inicioRepository.listStatusEvents("task", historySince),
    tasksRepository.taskDueByDay({ ...filters, archived: false }, viewer, { from: monday, to: sunday }),
  ]);
  const ids = new Set(rows.map((r) => r.id));
  const scopedEvents = events.filter((e) => ids.has(e.entityId));
  const statusAt = statusResolver(scopedEvents, tz);
  const state = taskDayState(statusAt, tz);
  const inProgressOn = (t: TaskListRow, day: string) =>
    localDayOf(t.createdAt, tz) <= day && statusAt(t.id, currentTaskStatus(t), day) === "en_proceso";

  const completedOn = new Map<string, Set<string>>();
  for (const e of scopedEvents) {
    if (e.after !== "completado") continue;
    const day = localDayOf(e.at, tz);
    const set = completedOn.get(day) ?? new Set<string>();
    set.add(e.entityId);
    completedOn.set(day, set);
  }
  const completedBetween = (from: string, to: string) => {
    const set = new Set<string>();
    for (const day of isoDateRange(from, to)) for (const id of completedOn.get(day) ?? []) set.add(id);
    return set.size;
  };

  const daily = (countOn: (day: string) => number) => dailySeries(inMemoryCounter(countOn), TREND_DAYS, now, tz);
  const [openDaily, overdueDaily, inProgressDaily, completedDaily] = await Promise.all([
    daily((day) => rows.filter((t) => state.open(t, day)).length),
    daily((day) => rows.filter((t) => state.overdue(t, day)).length),
    daily((day) => rows.filter((t) => inProgressOn(t, day)).length),
    daily((day) => completedOn.get(day)?.size ?? 0),
  ]);
  const valueOn = (series: DailyPoint[], day: string) => series.find((p) => p.date === day)?.value ?? 0;
  const beforeMonday = shiftIsoDate(monday, -1);
  const lastOf = (series: DailyPoint[]) => series.at(-1)?.value ?? 0;

  const thisWeekDone = completedBetween(monday, today);
  const lastWeekDone = completedBetween(shiftIsoDate(monday, -7), shiftIsoDate(today, -7));

  const inProgress = rows.filter((t) => currentTaskStatus(t) === "en_proceso");
  const activeAssignees = new Set(inProgress.map((t) => t.manager?.id).filter((id): id is string => !!id)).size;

  const kpis: TrendKpi[] = [
    trendKpi("abiertas", "Abiertas", openDaily, {
      change: lastOf(openDaily) - valueOn(openDaily, beforeMonday),
      goodWhen: "down",
      suffix: "esta semana",
    }),
    trendKpi("vencidas", "Vencidas", overdueDaily, {
      change: lastOf(overdueDaily) - valueOn(overdueDaily, beforeMonday),
      goodWhen: "down",
      suffix: "desde el lunes",
    }),
    { ...trendKpi("en_proceso", "En proceso", inProgressDaily, null), caption: activeAssigneesCaption(activeAssignees) },
    trendKpi(
      "completadas",
      "Completadas",
      completedDaily,
      { change: thisWeekDone - lastWeekDone, goodWhen: "up", suffix: "vs. semana pasada" },
      thisWeekDone,
    ),
  ];

  const byDay = new Map(dueDays.map((d) => [d.date, d]));
  const days = isoDateRange(monday, sunday).map((date) => ({
    date,
    due: byDay.get(date)?.due ?? 0,
    etapaKey: byDay.get(date)?.etapaKey ?? null,
  }));
  return {
    kpis,
    activeAssignees,
    week: { from: monday, to: sunday, total: days.reduce((sum, d) => sum + d.due, 0), days },
  };
}

// ── Esencial: cards per project (Estilos, #987) ──────────────────────────────

/** The due date of a row: commitment, else delivery. */
function rowDue(row: TaskListRow): string | null {
  const due = row.commitmentDate ?? row.deliveryDate ?? null;
  return due ? due.slice(0, 10) : null;
}

/** Rows in `sortListaTasks` order (the rows themselves, never the list items it sorts). */
function sortRows(rows: TaskListRow[], today: string): TaskListRow[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return sortListaTasks(rows.map(listItemOfRow), today).map((item) => byId.get(item.id)!);
}

/** Most overdue first, then the nearest due date (none last), then the name (es). */
function compareGroups(a: TareasProjectGroup, b: TareasProjectGroup): number {
  if (a.overdue !== b.overdue) return b.overdue - a.overdue;
  const dueA = a.rows.map(rowDue).filter((d): d is string => d !== null).sort()[0] ?? null;
  const dueB = b.rows.map(rowDue).filter((d): d is string => d !== null).sort()[0] ?? null;
  if (dueA !== dueB) {
    if (!dueA) return 1;
    if (!dueB) return -1;
    return dueA < dueB ? -1 : 1;
  }
  return a.project.name.localeCompare(b.project.name, "es");
}

/**
 * `qk.tareas.byProject(f)` loader (`getTareasByProject`): the Esencial cards,
 * one per project with a matching task. FORBIDDEN without Tareas. Two
 * statements at once, both over the same filters and `ViewerScope` (admin
 * tasks only in an administrator's "Responsable: Yo"):
 *
 * - the counts per project (`taskProjectCounts`, `mostrar` left out): open,
 *   overdue (before today in America/Mexico_City) and closed;
 * - the open rows (`mostrar` abiertas, or en_retraso when asked), at most
 *   `TAREAS_BY_PROJECT_LIMIT`; past it `truncated` is true.
 *
 * `open` is what the card shows: the overdue count with `mostrar=en_retraso`.
 * `completed` only counts with `mostrar=todas`: the other two show open work
 * only, so the cards then have no "N completadas". The filters come resolved:
 * a null responsable here is everyone (Esencial's "yo" default is applied by
 * the caller, `esencialResponsable`).
 */
export async function loadTareasByProject(
  user: AuthenticatedUser,
  input: { filters: TareasListFilters },
  now: Date = new Date(),
): Promise<TareasByProject> {
  requireTareasView(user);
  const viewer = viewerScopeOf(user);
  const today = todayInAppTimeZone(now);
  const filters = tareasViewFilters(user, viewer, input.filters, await loadTareasEtapas());
  if (!filters) return { groups: [], truncated: false };
  const mostrar = input.filters.mostrar ?? "todas";
  const openFilters: TaskFilters = { ...filters, mostrar: mostrar === "en_retraso" ? "en_retraso" : "abiertas", today };

  const [counts, page] = await Promise.all([
    tasksRepository.taskProjectCounts({ ...filters, mostrar: undefined }, viewer, today),
    tasksRepository.listTasksPage(openFilters, viewer, { cursor: null, limit: TAREAS_BY_PROJECT_LIMIT }),
  ]);

  const rowsByProject = new Map<string, TaskListRow[]>();
  for (const row of page.rows) {
    const list = rowsByProject.get(row.projectId) ?? [];
    list.push(row);
    rowsByProject.set(row.projectId, list);
  }

  const groups: TareasProjectGroup[] = [];
  for (const c of counts) {
    const open = mostrar === "en_retraso" ? c.overdue : c.open;
    const completed = mostrar === "todas" ? c.completed : 0;
    if (open === 0 && completed === 0) continue;
    groups.push({
      project: { id: c.projectId, name: c.projectName },
      open,
      overdue: c.overdue,
      completed,
      rows: sortRows(rowsByProject.get(c.projectId) ?? [], today),
    });
  }
  groups.sort(compareGroups);
  return { groups, truncated: page.nextCursor !== null };
}
