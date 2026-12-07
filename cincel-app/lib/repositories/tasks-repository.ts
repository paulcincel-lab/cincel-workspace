import { and, asc, desc, eq, getTableColumns, gte, inArray, isNull, lt, lte, ne, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/lib/db/client";
import {
  contacts,
  historyEvents,
  projectSpaces,
  projects,
  staff,
  taskAttachments,
  taskChecklistItems,
  taskDependencies,
  taskLinks,
  taskStatuses,
  taskSupport,
  tasks,
  workflowPhases,
  workflows,
  foldedText,
} from "@/lib/db/schema";
import { foldText } from "@/lib/search/search";
import { closedAtPatch } from "@/lib/project-flow/closing";
import { TASK_ETAPA_CHANGE_FORBIDDEN, flowError } from "@/lib/project-flow/errors";
import { completionsFromStatusEvents } from "@/lib/dashboard/task-trend";
import { assertAdminAssignees, todayInAppTimeZone } from "@/lib/project-flow/admin-tasks";
import type { AdminTaskFilters } from "@/lib/validation/project-flow";
import { listHistory, recordChanges, recordComment } from "@/lib/repositories/history-repository";
import { assertSpaceInProject } from "@/lib/repositories/project-spaces-repository";
import { assertPhaseInWorkflow } from "@/lib/repositories/workflow-phases-repository";
import { underlyingStatus } from "@/lib/repositories/task-statuses-repository";
import { UNSCOPED_VIEWER, scopeTaskDto } from "@/lib/auth/viewer-scope";
import { normalizeTaskLinkUrl } from "@/lib/tasks/task-links";
import type { TaskSortColumn, TaskSortDir } from "@/lib/tareas/sort";
import {
  EMPTY_SUMMARY_COUNTS,
  SIN_ETAPA_LABEL,
  SIN_ETAPA_SORT,
  compareSummaryProjects,
  compareSummaryEtapas,
  type TareasSummary,
  type TareasSummaryCounts,
  type TareasSummaryProject,
  type TareasSummaryUnfilteredProject,
  summaryEtapaKey,
} from "@/lib/tareas/summary";
import {
  EMPTY_MY_TASKS_COUNTS,
  type MyTasksCounts,
  type MyTasksSummary,
  type MyTasksSummaryProject,
} from "@/lib/my-space/my-tasks-summary";
import type {
  AdminTaskInput,
  HistoryEvent,
  StaffRef,
  Task,
  TaskAttachment,
  TaskChecklistItem,
  TaskDetail,
  TaskFilters,
  TaskKind,
  TaskLastComment,
  TaskLink,
  TaskLinkInput,
  TaskListItem,
  TaskListRow,
  TaskPatch,
  TaskRef,
  TaskStatus,
  SubtaskInput,
  UserTaskInput,
  ViewerScope,
} from "@/lib/types/core";

type TaskRow = typeof tasks.$inferSelect;

const clean = (v: string | null | undefined): string | null => {
  const t = v?.trim();
  return t ? t : null;
};

export function toTask(row: TaskRow): Task {
  return {
    id: row.id,
    projectId: row.projectId,
    kind: row.kind,
    templateId: row.templateId,
    workflowId: row.workflowId,
    phaseId: row.phaseId,
    spaceId: row.spaceId,
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
    title: row.title,
    notes: row.notes,
    createdById: row.createdById,
    managerId: row.managerId,
    status: row.status,
    customStatusId: row.customStatusId,
    priority: row.priority,
    sortOrder: row.sortOrder,
    commitmentDate: row.commitmentDate,
    reviewDate: row.reviewDate,
    deliveryDate: row.deliveryDate,
    estimatedHours: row.estimatedHours ?? null,
    archived: row.archived,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toChecklistItem(row: typeof taskChecklistItems.$inferSelect): TaskChecklistItem {
  return { id: row.id, title: row.title, completed: row.completed, sortOrder: row.sortOrder };
}

const ALLOWED_ATTACHMENT_MIME = /^image\/|^text\/plain$/;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

function toAttachment(row: {
  id: string;
  taskId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date;
  uploadedById: string | null;
  uploadedByName: string | null;
  checklistItemId: string | null;
}): TaskAttachment {
  return {
    id: row.id,
    taskId: row.taskId,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    uploadedBy: row.uploadedById ? { id: row.uploadedById, name: row.uploadedByName ?? "" } : null,
    checklistItemId: row.checklistItemId,
    createdAt: row.createdAt.toISOString(),
  };
}

async function listTaskAttachments(taskId: string): Promise<TaskAttachment[]> {
  const rows = await db
    .select({
      id: taskAttachments.id,
      taskId: taskAttachments.taskId,
      fileName: taskAttachments.fileName,
      mimeType: taskAttachments.mimeType,
      sizeBytes: taskAttachments.sizeBytes,
      createdAt: taskAttachments.createdAt,
      uploadedById: taskAttachments.uploadedById,
      uploadedByName: staff.name,
      checklistItemId: taskAttachments.checklistItemId,
    })
    .from(taskAttachments)
    .leftJoin(staff, eq(staff.id, taskAttachments.uploadedById))
    .where(eq(taskAttachments.taskId, taskId))
    .orderBy(asc(taskAttachments.createdAt));
  return rows.map(toAttachment);
}

/**
 * Attaches a file to a task as a comment (#425): validates type/size, stores
 * the bytes, and — matching how a plain-text comment is recorded — logs a
 * "comentario" history entry so it shows in the task's timeline.
 */
export async function addTaskAttachment(
  taskId: string,
  file: { name: string; mimeType: string; data: Buffer },
  actorId: string
): Promise<TaskAttachment> {
  if (!ALLOWED_ATTACHMENT_MIME.test(file.mimeType)) {
    throw new Error("TASK_ATTACHMENT_TYPE_NOT_ALLOWED");
  }
  if (file.data.byteLength === 0 || file.data.byteLength > MAX_ATTACHMENT_BYTES) {
    throw new Error("TASK_ATTACHMENT_TOO_LARGE");
  }

  const [row] = await db
    .insert(taskAttachments)
    .values({
      taskId,
      fileName: file.name.slice(0, 255) || "archivo",
      mimeType: file.mimeType,
      sizeBytes: file.data.byteLength,
      data: file.data,
      uploadedById: actorId,
    })
    .returning();

  await recordComment({
    entity: "task",
    entityId: taskId,
    actorId,
    comment: `Adjuntó un archivo: ${row.fileName}`,
  });

  const [uploader] = await db.select({ name: staff.name }).from(staff).where(eq(staff.id, actorId));
  return toAttachment({ ...row, uploadedByName: uploader?.name ?? null });
}

/** File bytes for the download route — kept out of every other query so list views never load them. */
export async function getTaskAttachmentData(
  id: string
): Promise<{ taskId: string; fileName: string; mimeType: string; data: Buffer } | null> {
  const [row] = await db
    .select({
      taskId: taskAttachments.taskId,
      fileName: taskAttachments.fileName,
      mimeType: taskAttachments.mimeType,
      data: taskAttachments.data,
    })
    .from(taskAttachments)
    .where(eq(taskAttachments.id, id))
    .limit(1);
  return row ?? null;
}

function toTaskLink(row: typeof taskLinks.$inferSelect): TaskLink {
  return {
    id: row.id,
    taskId: row.taskId,
    kind: row.kind as TaskLink["kind"],
    title: row.title,
    url: row.url,
    createdAt: row.createdAt.toISOString(),
  };
}

async function listTaskLinks(taskId: string): Promise<TaskLink[]> {
  const rows = await db.select().from(taskLinks).where(eq(taskLinks.taskId, taskId)).orderBy(asc(taskLinks.createdAt));
  return rows.map(toTaskLink);
}

const TASK_LINK_KIND_LABEL = { interno: "interno", cliente: "del cliente" } as const;

export async function addTaskLink(taskId: string, input: TaskLinkInput, actorId: string): Promise<TaskLink> {
  const title = input.title.trim();
  if (!title) throw new Error("TASK_LINK_TITLE_REQUIRED");
  const url = normalizeTaskLinkUrl(input.url);
  if (!url) throw new Error("TASK_LINK_URL_INVALID");
  if (input.kind !== "interno" && input.kind !== "cliente") throw new Error("TASK_LINK_KIND_INVALID");

  await loadLiveTask(taskId);
  const [row] = await db.insert(taskLinks).values({ taskId, kind: input.kind, title, url, createdById: actorId }).returning();
  await recordComment({
    entity: "task",
    entityId: taskId,
    actorId,
    comment: `Agregó un enlace ${TASK_LINK_KIND_LABEL[input.kind]}: ${title}`,
  });
  return toTaskLink(row);
}

export async function removeTaskLink(id: string, actorId: string): Promise<void> {
  const [row] = await db.delete(taskLinks).where(eq(taskLinks.id, id)).returning();
  if (!row) return;
  await recordComment({
    entity: "task",
    entityId: row.taskId,
    actorId,
    comment: `Quitó un enlace ${TASK_LINK_KIND_LABEL[row.kind as TaskLink["kind"]]}: ${row.title}`,
  });
}

const TASK_TRACKED_FIELDS = [
  "title",
  "notes",
  "phaseId",
  "spaceId",
  "workflowId",
  "managerId",
  "status",
  "customStatusId",
  "priority",
  "commitmentDate",
  "reviewDate",
  "deliveryDate",
  "estimatedHours",
  "archived",
] as const;

async function loadSupport(taskIds: string[]): Promise<Map<string, StaffRef[]>> {
  const out = new Map<string, StaffRef[]>();
  if (taskIds.length === 0) return out;
  const rows = await db
    .select({ taskId: taskSupport.taskId, id: staff.id, name: staff.name })
    .from(taskSupport)
    .innerJoin(staff, eq(staff.id, taskSupport.staffId))
    .where(and(inArray(taskSupport.taskId, taskIds), isNull(staff.deletedAt)))
    .orderBy(asc(staff.name));
  for (const r of rows) {
    const list = out.get(r.taskId) ?? [];
    list.push({ id: r.id, name: r.name });
    out.set(r.taskId, list);
  }
  return out;
}

/**
 * The kind condition (BE §8.6): admin tasks are left out unless asked for,
 * and only an administrator viewer can ask. A non-admin asking only for admin
 * tasks gets nothing.
 */
function kindCondition(kind: TaskFilters["kind"], viewer: ViewerScope) {
  const asked = kind ? (Array.isArray(kind) ? kind : [kind]) : [];
  const kinds = viewer.isAdmin ? asked : asked.filter((k) => k !== "admin");
  if (kinds.length > 0) return inArray(tasks.kind, kinds);
  if (asked.length > 0) return sql`false`;
  return ne(tasks.kind, "admin");
}

/** Today in the org time zone (America/Mexico_City), or the given `YYYY-MM-DD`. */
function todaySql(today?: string): SQL {
  return today ? sql`${today}::date` : sql`(now() at time zone 'America/Mexico_City')::date`;
}

/** A task's due date (`taskDueDate`): commitment, then delivery. */
export function taskDueSql(): SQL {
  return sql`coalesce(${tasks.commitmentDate}, ${tasks.deliveryDate})`;
}

/**
 * Open: not completado and not in a live custom status that closes. A
 * subquery, so it holds whatever the statement joins.
 */
export function openTaskSql(): SQL {
  return sql`(${tasks.status} <> 'completado' and not exists (select 1 from core.task_statuses ts_open where ts_open.id = ${tasks.customStatusId} and ts_open.deleted_at is null and ts_open.closes))`;
}

/** Open and due before today. */
function overdueTaskSql(today?: string): SQL {
  return sql`(${openTaskSql()} and ${taskDueSql()} < ${todaySql(today)})`;
}

/** The Tareas "Mostrar" filter: abiertas = open; en_retraso = open and overdue. */
function mostrarCondition(mostrar: TaskFilters["mostrar"], today?: string): SQL | undefined {
  if (mostrar === "abiertas") return openTaskSql();
  if (mostrar === "en_retraso") return overdueTaskSql(today);
  return undefined;
}

/**
 * The list filters. With `topLevelOnly` (#1047): top-level tasks only (no
 * parent, or a soft-deleted one), each matching itself or through a live
 * child that matches (the parent then shows as the child's context). The
 * parent keeps the scope filters (live, archived, kind, project, etapa).
 */
export function whereFilters(f: TaskFilters, viewer: ViewerScope) {
  if (!f.topLevelOnly) return rowFilters(f, viewer);
  return and(
    topLevelTaskSql(),
    isNull(tasks.deletedAt),
    isNull(projects.deletedAt),
    f.archived === undefined ? eq(tasks.archived, false) : eq(tasks.archived, f.archived),
    kindCondition(f.kind, viewer),
    f.projectId ? eq(tasks.projectId, f.projectId) : undefined,
    f.projectIds && f.projectIds.length > 0 ? inArray(tasks.projectId, f.projectIds) : undefined,
    f.workflowId ? eq(tasks.workflowId, f.workflowId) : undefined,
    f.withoutWorkflow ? isNull(tasks.workflowId) : undefined,
    matchesWithSubtasks(f, viewer)
  );
}

/** No parent, or a soft-deleted one (such a child behaves as top-level). */
function topLevelTaskSql(): SQL {
  return sql`(${tasks.parentTaskId} is null or not exists (select 1 from core.tasks live_parent where live_parent.id = ${tasks.parentTaskId} and live_parent.deleted_at is null))`;
}

/**
 * The parents of the live children matching `f`, as an uncorrelated
 * subquery: its `tasks` is the child, so `rowFilters` reads the child.
 */
function parentsOfMatchingChildren(f: TaskFilters, viewer: ViewerScope) {
  return db
    .select({ id: tasks.parentTaskId })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(workflowPhases, eq(workflowPhases.id, tasks.phaseId))
    .leftJoin(projectSpaces, eq(projectSpaces.id, tasks.spaceId))
    .where(and(rowFilters(f, viewer), sql`${tasks.parentTaskId} is not null`));
}

/** The task matches `f` itself, or one of its live children does. */
function matchesWithSubtasks(f: TaskFilters, viewer: ViewerScope): SQL {
  return or(rowFilters(f, viewer), inArray(tasks.id, parentsOfMatchingChildren(f, viewer)))!;
}

/** The filters on the task row itself (parents and subtasks alike). */
function rowFilters(f: TaskFilters, viewer: ViewerScope) {
  const statuses = f.status ? (Array.isArray(f.status) ? f.status : [f.status]) : undefined;
  return and(
    isNull(tasks.deletedAt),
    isNull(projects.deletedAt),
    f.archived === undefined ? eq(tasks.archived, false) : eq(tasks.archived, f.archived),
    f.projectId ? eq(tasks.projectId, f.projectId) : undefined,
    f.projectIds && f.projectIds.length > 0 ? inArray(tasks.projectId, f.projectIds) : undefined,
    f.workflowId ? eq(tasks.workflowId, f.workflowId) : undefined,
    f.withoutWorkflow ? isNull(tasks.workflowId) : undefined,
    f.phaseId ? eq(tasks.phaseId, f.phaseId) : undefined,
    f.spaceId ? eq(tasks.spaceId, f.spaceId) : undefined,
    kindCondition(f.kind, viewer),
    statuses && statuses.length > 0 ? inArray(tasks.status, statuses) : undefined,
    f.managerId ? eq(tasks.managerId, f.managerId) : undefined,
    f.unassigned ? isNull(tasks.managerId) : undefined,
    f.involvesStaffId
      ? or(
          eq(tasks.managerId, f.involvesStaffId),
          sql`exists (select 1 from core.task_support ts where ts.task_id = ${tasks.id} and ts.staff_id = ${f.involvesStaffId})`
        )
      : undefined,
    f.dateFrom
      ? or(gte(tasks.commitmentDate, f.dateFrom), gte(tasks.reviewDate, f.dateFrom), gte(tasks.deliveryDate, f.dateFrom))
      : undefined,
    f.dateTo
      ? or(lte(tasks.commitmentDate, f.dateTo), lte(tasks.reviewDate, f.dateTo), lte(tasks.deliveryDate, f.dateTo))
      : undefined,
    f.search ? (f.searchFolded ? foldedSearchMatch(f.search) : searchMatch(f.search)) : undefined,
    mostrarCondition(f.mostrar, f.today),
    f.commitment ? commitmentWindow(f.commitment) : undefined
  );
}

/** `TaskFilters.commitment` (Mi espacio, #1051): the commitment date in a window, or undated too. */
function commitmentWindow(w: NonNullable<TaskFilters["commitment"]>): SQL | undefined {
  const inWindow = and(
    w.from || w.to ? sql`${tasks.commitmentDate} is not null` : undefined,
    w.from ? gte(tasks.commitmentDate, w.from) : undefined,
    w.to ? lte(tasks.commitmentDate, w.to) : undefined
  );
  if (!w.orUndated) return inWindow;
  return or(isNull(tasks.commitmentDate), inWindow);
}

/** Title, fase name or espacio name (listTasks joins both). */
function searchMatch(search: string) {
  const pattern = "%" + search.trim() + "%";
  return or(
    sql`${tasks.title} ilike ${pattern}`,
    sql`${workflowPhases.name} ilike ${pattern}`,
    sql`${projectSpaces.name} ilike ${pattern}`
  );
}

/**
 * `searchMatch` without accents or case (`TaskFilters.searchFolded`): the
 * folded title, fase and espacio contain the folded search, LIKE wildcards
 * escaped. The title side is what `idx_tasks_title_folded_trgm` indexes.
 */
function foldedSearchMatch(search: string) {
  const pattern = "%" + foldText(search).replace(/[\\%_]/g, (c) => `\\${c}`) + "%";
  return or(
    sql`${foldedText(tasks.title)} like ${pattern}`,
    sql`${foldedText(workflowPhases.name)} like ${pattern}`,
    sql`${foldedText(projectSpaces.name)} like ${pattern}`
  );
}

/**
 * Per-task aggregates as grouped derived tables, LEFT JOINed on the task id
 * (one statement, no correlated subqueries). Built per call: the subqueries
 * hang off `db`.
 */
function taskAggregates() {
  const subtask = alias(tasks, "subtask");
  const dependency = alias(tasks, "dependency");
  const checklist = db
    .select({
      taskId: taskChecklistItems.taskId,
      total: sql<number>`count(*)::int`.as("checklist_total"),
      done: sql<number>`(count(*) filter (where ${taskChecklistItems.completed}))::int`.as("checklist_done"),
    })
    .from(taskChecklistItems)
    .groupBy(taskChecklistItems.taskId)
    .as("checklist_agg");
  // Live children only: deleted and archived subtasks don't count.
  const subtasks = db
    .select({
      taskId: subtask.parentTaskId,
      total: sql<number>`count(*)::int`.as("subtask_total"),
      done: sql<number>`(count(*) filter (where ${subtask.status} = 'completado'))::int`.as("subtask_done"),
    })
    .from(subtask)
    .where(and(isNull(subtask.deletedAt), eq(subtask.archived, false), sql`${subtask.parentTaskId} is not null`))
    .groupBy(subtask.parentTaskId)
    .as("subtask_agg");
  // Open dependencies only: completado, deleted and archived ones don't count.
  const dependencies = db
    .select({ taskId: taskDependencies.taskId, open: sql<number>`count(*)::int`.as("waiting_on") })
    .from(taskDependencies)
    .innerJoin(dependency, eq(dependency.id, taskDependencies.dependsOnTaskId))
    .where(and(isNull(dependency.deletedAt), eq(dependency.archived, false), ne(dependency.status, "completado")))
    .groupBy(taskDependencies.taskId)
    .as("dependency_agg");
  const support = db
    .select({
      taskId: taskSupport.taskId,
      people: sql<StaffRef[] | string>`json_agg(json_build_object('id', ${staff.id}, 'name', ${staff.name}) order by ${staff.name} asc)`.as(
        "support_people"
      ),
    })
    .from(taskSupport)
    .innerJoin(staff, eq(staff.id, taskSupport.staffId))
    .where(isNull(staff.deletedAt))
    .groupBy(taskSupport.taskId)
    .as("support_agg");
  // The count and the newest comment (#1294): author, date and the first characters of the text.
  const commentAuthor = alias(staff, "comment_author");
  const comments = db
    .select({
      taskId: historyEvents.entityId,
      total: sql<number>`count(*)::int`.as("comment_total"),
      last: sql<TaskLastComment | string | null>`(array_agg(json_build_object('text', left(${historyEvents.comment}, ${LAST_COMMENT_CHARS}), 'at', ${historyEvents.eventAt}, 'authorName', ${commentAuthor.name}) order by ${historyEvents.eventAt} desc, ${historyEvents.id} desc))[1]`.as(
        "comment_last"
      ),
    })
    .from(historyEvents)
    .leftJoin(commentAuthor, eq(commentAuthor.id, historyEvents.actorId))
    .where(and(eq(historyEvents.entity, "task"), eq(historyEvents.kind, "comentario")))
    .groupBy(historyEvents.entityId)
    .as("comment_agg");
  const attachments = db
    .select({ taskId: taskAttachments.taskId, total: sql<number>`count(*)::int`.as("attachment_total") })
    .from(taskAttachments)
    .groupBy(taskAttachments.taskId)
    .as("attachment_agg");
  return { checklist, subtasks, dependencies, support, comments, attachments };
}

/** Characters of the newest comment the list rows carry (the cell truncates further). */
const LAST_COMMENT_CHARS = 280;

/** The `comment_last` JSON of a list row as a `TaskLastComment` (the driver may hand back the JSON text). */
function lastCommentOf(value: TaskLastComment | string | null): TaskLastComment | null {
  if (!value) return null;
  const raw = (typeof value === "string" ? JSON.parse(value) : value) as { text?: unknown; at?: unknown; authorName?: unknown };
  if (typeof raw.text !== "string") return null;
  return {
    text: raw.text,
    at: raw.at instanceof Date ? raw.at.toISOString() : String(raw.at ?? ""),
    authorName: typeof raw.authorName === "string" ? raw.authorName : null,
  };
}

const countOf = (column: SQLWrapper) => sql<number>`coalesce(${column}, 0)::int`;

/** A copy without the large `notes` field (slim list rows). */
function withoutNotes<T extends { notes: unknown }>(value: T): Omit<T, "notes"> {
  const out: Partial<T> = { ...value };
  delete out.notes;
  return out as Omit<T, "notes">;
}

/**
 * Extra parts of a paged task list statement (`listTasksPage`,
 * `listBoardColumns`): a condition (keyset, board column), the order, a row
 * limit, the whole-result count, and the ranked board subquery to join.
 */
type TaskListPageQuery = {
  where?: SQL;
  orderBy?: SQL[];
  limit?: number;
  /** Adds `count(*) over ()`: the rows matching before the limit. */
  withTotal?: boolean;
  /** Joins the board ranking and keeps the first `perColumn` rows of each column. */
  ranked?: { subquery: ReturnType<typeof rankedBoardSubquery>; perColumn: number };
  /** Selects these sort keys as one JSON array (`sortValues`), for a column sort's cursor (#1044). */
  sortValues?: SQL[];
  /** Joins each row's live children (ids, open count, those matching `filters`) and the page's subtask total (#1047). */
  subtasks?: { filters: TaskFilters };
};

/**
 * The task list statement shared by `listTasks`, `listTaskRows` and the paged
 * reads. `slim` leaves `notes` out and adds the comment and attachment counts.
 */
async function selectTaskList(filters: TaskFilters, viewer: ViewerScope, slim: boolean, page: TaskListPageQuery = {}) {
  const agg = taskAggregates();
  const parent = alias(tasks, "parent_task");
  const taskColumns = withoutNotes(getTableColumns(tasks));
  const ranked = page.ranked?.subquery;
  const info = page.subtasks ? subtaskInfoAggregate(page.subtasks.filters, viewer) : null;
  const query = db
    .select({
      task: taskColumns,
      notes: slim ? sql<string | null>`null` : tasks.notes,
      projectName: projects.name,
      clientName: contacts.name,
      workflowId: workflows.id,
      workflowKey: workflows.key,
      workflowName: workflows.name,
      workflowSortOrder: workflows.sortOrder,
      phaseName: workflowPhases.name,
      phaseSortOrder: workflowPhases.sortOrder,
      spaceName: projectSpaces.name,
      managerName: staff.name,
      customStatusName: taskStatuses.name,
      customStatusCloses: taskStatuses.closes,
      customStatusCountsAsCompleted: taskStatuses.countsAsCompleted,
      checklistTotal: countOf(agg.checklist.total),
      checklistDone: countOf(agg.checklist.done),
      // A deleted parent reads as no parent title ("Tarea padre eliminada").
      parentTitle: parent.title,
      subtaskCount: countOf(agg.subtasks.total),
      subtaskDoneCount: countOf(agg.subtasks.done),
      waitingOn: countOf(agg.dependencies.open),
      support: agg.support.people,
      commentCount: countOf(agg.comments.total),
      lastComment: agg.comments.last,
      attachmentCount: countOf(agg.attachments.total),
      pageTotal: page.withTotal ? sql<number>`(count(*) over ())::int` : sql<number>`0`,
      columnKey: ranked ? sql<string | null>`${ranked.columnKey}` : sql<string | null>`null`,
      columnTotal: ranked ? sql<number>`${ranked.columnTotal}` : sql<number>`0`,
      sortValues: page.sortValues
        ? sql<unknown>`json_build_array(${sql.join(page.sortValues, sql`, `)})`
        : sql<unknown>`null`,
      subtaskIds: info ? sql<string[] | string | null>`${info.ids}` : sql<null>`null`,
      subtaskOpen: info ? countOf(info.open) : sql<number>`0`,
      matchedSubtaskIds: info ? sql<string[] | string | null>`${info.matched}` : sql<null>`null`,
      selfMatch:
        page.subtasks?.filters.topLevelOnly
          ? sql<boolean>`coalesce((${rowFilters(page.subtasks.filters, viewer)}), false)`
          : sql<boolean>`true`,
      subtaskPageTotal:
        info && page.withTotal ? sql<number>`(sum(coalesce(${agg.subtasks.total}, 0)) over ())::int` : sql<number>`0`,
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    // A project's client is optional (project flow): a left join keeps its tasks.
    .leftJoin(contacts, eq(contacts.id, projects.clientId))
    .leftJoin(workflows, eq(workflows.id, tasks.workflowId))
    .leftJoin(workflowPhases, eq(workflowPhases.id, tasks.phaseId))
    .leftJoin(projectSpaces, eq(projectSpaces.id, tasks.spaceId))
    .leftJoin(staff, eq(staff.id, tasks.managerId))
    .leftJoin(taskStatuses, and(eq(taskStatuses.id, tasks.customStatusId), isNull(taskStatuses.deletedAt)))
    .leftJoin(parent, and(eq(parent.id, tasks.parentTaskId), isNull(parent.deletedAt)))
    .leftJoin(agg.checklist, eq(agg.checklist.taskId, tasks.id))
    .leftJoin(agg.subtasks, eq(agg.subtasks.taskId, tasks.id))
    .leftJoin(agg.dependencies, eq(agg.dependencies.taskId, tasks.id))
    .leftJoin(agg.support, eq(agg.support.taskId, tasks.id))
    // `listTasks` has no use for these two: a false join condition skips them.
    .leftJoin(agg.comments, slim ? eq(agg.comments.taskId, tasks.id) : sql`false`)
    .leftJoin(agg.attachments, slim ? eq(agg.attachments.taskId, tasks.id) : sql`false`)
    .$dynamic();
  if (ranked) query.innerJoin(ranked, eq(ranked.id, tasks.id));
  if (info) query.leftJoin(info, eq(info.parentId, tasks.id));
  query
    .where(
      and(
        whereFilters(filters, viewer),
        page.where,
        page.ranked ? lte(page.ranked.subquery.rowNumber, page.ranked.perColumn) : undefined
      )
    )
    // Etapa, then fase, then manual order (BE §8.6); tasks without one go last.
    .orderBy(
      ...(page.orderBy ?? [
        sql`${workflows.sortOrder} asc nulls last`,
        sql`${workflowPhases.sortOrder} asc nulls last`,
        sql`${tasks.sortOrder} asc nulls last`,
        asc(tasks.commitmentDate),
        asc(tasks.title),
      ])
    );
  if (page.limit !== undefined) query.limit(page.limit);
  const rows = await query;

  return rows.map((r) => {
    const people = typeof r.support === "string" ? (JSON.parse(r.support) as StaffRef[]) : r.support;
    const item: TaskListItem = scopeTaskDto({
      ...toTask({ ...r.task, notes: r.notes }),
      customStatus:
        r.task.customStatusId && r.customStatusName
          ? {
              id: r.task.customStatusId,
              name: r.customStatusName,
              closes: Boolean(r.customStatusCloses),
              countsAsCompleted: Boolean(r.customStatusCountsAsCompleted),
            }
          : null,
      project: { id: r.task.projectId, name: r.projectName, clientName: r.clientName ?? null },
      workflow: r.workflowId
        ? { id: r.workflowId, key: r.workflowKey!, name: r.workflowName!, sortOrder: r.workflowSortOrder! }
        : null,
      phase: r.task.phaseId && r.phaseName ? { id: r.task.phaseId, name: r.phaseName, sortOrder: r.phaseSortOrder! } : null,
      space: r.task.spaceId && r.spaceName ? { id: r.task.spaceId, name: r.spaceName } : null,
      manager: r.task.managerId ? { id: r.task.managerId, name: r.managerName! } : null,
      support: (people ?? []).map((p) => ({ id: p.id, name: p.name })),
      checklist: { total: r.checklistTotal, completed: r.checklistDone },
      parentTaskId: r.task.parentTaskId,
      parentTitle: r.task.parentTaskId ? (r.parentTitle ?? null) : null,
      subtaskCount: r.subtaskCount,
      subtaskDoneCount: r.subtaskDoneCount,
      waitingOn: r.waitingOn,
    }, viewer);
    const sortKey: TaskPageSortKey = [
      r.workflowSortOrder ?? SORT_LAST,
      r.phaseSortOrder ?? SORT_LAST,
      r.task.sortOrder ?? SORT_LAST,
      r.task.commitmentDate ?? DATE_LAST,
      r.task.id,
    ];
    return {
      item,
      commentCount: r.commentCount,
      lastComment: lastCommentOf(r.lastComment),
      attachmentCount: r.attachmentCount,
      sortKey,
      pageTotal: Number(r.pageTotal),
      columnKey: r.columnKey,
      columnTotal: Number(r.columnTotal),
      sortValues: (typeof r.sortValues === "string" ? JSON.parse(r.sortValues) : r.sortValues) as ColumnSortValue[] | null,
      subtasks: info
        ? {
            ids: jsonIds(r.subtaskIds),
            open: Number(r.subtaskOpen),
            matched: r.selfMatch ? [] : jsonIds(r.matchedSubtaskIds),
            pageTotal: Number(r.subtaskPageTotal),
          }
        : null,
    };
  });
}

/** Task list rows for `viewer`: admin tasks and client names only for administrators (BE §8.6, §12). */
export async function listTasks(filters: TaskFilters, viewer: ViewerScope): Promise<TaskListItem[]> {
  return (await selectTaskList(filters, viewer, false)).map((r) => r.item);
}

/**
 * Slim list rows (`TaskListRow`): the `listTasks` rows and order without
 * `notes`, plus flat counts, in one statement (aggregate joins).
 */
export async function listTaskRows(filters: TaskFilters, viewer: ViewerScope): Promise<TaskListRow[]> {
  return (await selectTaskList(filters, viewer, true)).map(toTaskListRow);
}

/** A slim statement row → `TaskListRow`. */
function toTaskListRow({
  item,
  commentCount,
  lastComment,
  attachmentCount,
}: {
  item: TaskListItem;
  commentCount: number;
  lastComment: TaskLastComment | null;
  attachmentCount: number;
}): TaskListRow {
  return {
    ...withoutNotes(item),
    subtaskDone: item.subtaskDoneCount,
    commentCount,
    lastComment,
    attachmentCount,
    checklistTotal: item.checklist.total,
    checklistDone: item.checklist.completed,
  };
}

// ── Paged reads (Query Migration 4a, #955) ──────────────────────────────────

/** Sorts after every real `sort_order` (nulls last). */
const SORT_LAST = 2147483647;
/** Sorts after every real date (nulls last). */
const DATE_LAST = "9999-12-31";

/** Keyset of the paged order: etapa, fase and manual order, commitment date, id. */
type TaskPageSortKey = [number, number, number, string, string];

/** The paged order's keys as SQL: the `selectTaskList` order with nulls last and `id` as the tie-break. */
function pageSortExpressions(): SQL[] {
  return [
    sql`coalesce(${workflows.sortOrder}, ${sql.raw(String(SORT_LAST))})`,
    sql`coalesce(${workflowPhases.sortOrder}, ${sql.raw(String(SORT_LAST))})`,
    sql`coalesce(${tasks.sortOrder}, ${sql.raw(String(SORT_LAST))})`,
    sql`coalesce(${tasks.commitmentDate}, ${sql.raw(`'${DATE_LAST}'::date`)})`,
    sql`${tasks.id}`,
  ];
}

const pageOrderBy = (): SQL[] => pageSortExpressions().map((e) => sql`${e} asc`);

/** Rows strictly after the cursor in the paged order. */
function afterCursor(key: TaskPageSortKey): SQL {
  const [w, p, s, d, id] = key;
  return sql`(${sql.join(pageSortExpressions(), sql`, `)}) > (${w}::int, ${p}::int, ${s}::int, ${d}::date, ${id}::uuid)`;
}

/** Opaque page cursor: the last row's sort key, base64url JSON. */
export function encodeTaskCursor(key: TaskPageSortKey): string {
  return Buffer.from(JSON.stringify(key), "utf8").toString("base64url");
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A cursor from `encodeTaskCursor`; anything else is INVALID. */
export function decodeTaskCursor(cursor: string): TaskPageSortKey {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw new Error("INVALID: cursor");
  }
  const ok =
    Array.isArray(value) &&
    value.length === 5 &&
    value.slice(0, 3).every((n) => Number.isInteger(n)) &&
    typeof value[3] === "string" &&
    ISO_DATE_RE.test(value[3]) &&
    typeof value[4] === "string" &&
    UUID_RE.test(value[4]);
  if (!ok) throw new Error("INVALID: cursor");
  return value as TaskPageSortKey;
}

/**
 * The board column a task sits in: `custom:<id>` for a live custom status,
 * else its base status (`statusSelectValue` on the client). Needs the
 * `task_statuses` join of the list statement.
 */
function boardColumnKey(): SQL<string> {
  return sql<string>`(case when ${taskStatuses.id} is not null then 'custom:' || ${taskStatuses.id}::text else ${tasks.status}::text end)`;
}

/**
 * Every matching task with its board column, its rank inside the column (in
 * the paged order) and the column's total, as a derived table. One window
 * pass: `row_number()` and `count(*)` over `PARTITION BY` the column.
 */
function rankedBoardSubquery(filters: TaskFilters, viewer: ViewerScope) {
  const column = boardColumnKey();
  return db
    .select({
      id: tasks.id,
      columnKey: sql<string>`${column}`.as("board_column"),
      rowNumber: sql<number>`(row_number() over (partition by ${column} order by ${sql.join(pageOrderBy(), sql`, `)}))::int`.as(
        "board_rank"
      ),
      columnTotal: sql<number>`(count(*) over (partition by ${column}))::int`.as("board_total"),
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(workflows, eq(workflows.id, tasks.workflowId))
    .leftJoin(workflowPhases, eq(workflowPhases.id, tasks.phaseId))
    .leftJoin(projectSpaces, eq(projectSpaces.id, tasks.spaceId))
    .leftJoin(taskStatuses, and(eq(taskStatuses.id, tasks.customStatusId), isNull(taskStatuses.deletedAt)))
    .where(whereFilters(filters, viewer))
    .as("board_ranked");
}

export type TaskRowsPage = {
  rows: TaskListRow[];
  nextCursor: string | null;
  total: number;
  /** With `topLevelOnly` (#1047): the live subtasks of every matching task ("n subtareas"). */
  subtaskTotal?: number;
};

// ── "retraso" order (Tareas Analítico, #988) ────────────────────────────────

/** Keyset of the "retraso" order: rank (0 overdue, 1 open, 2 closed), due date (nulls last), id. */
type TaskRetrasoSortKey = ["r", number, string, string];

/** The "retraso" order's keys as SQL: overdue first, then open, then closed; each by due date, then id. */
function retrasoSortExpressions(today?: string): SQL[] {
  return [
    sql`(case when ${overdueTaskSql(today)} then 0 when ${openTaskSql()} then 1 else 2 end)`,
    sql`coalesce(${taskDueSql()}, ${sql.raw(`'${DATE_LAST}'::date`)})`,
    sql`${tasks.id}`,
  ];
}

/** Rows strictly after the cursor in the "retraso" order. */
function afterRetrasoCursor(key: TaskRetrasoSortKey, today?: string): SQL {
  const [, rank, due, id] = key;
  return sql`(${sql.join(retrasoSortExpressions(today), sql`, `)}) > (${rank}::int, ${due}::date, ${id}::uuid)`;
}

/** The "retraso" sort key of a row, as the SQL computes it (`today` in the org time zone). */
function retrasoSortKey(row: TaskListItem, today: string): TaskRetrasoSortKey {
  const due = row.commitmentDate ?? row.deliveryDate ?? null;
  const closed = row.status === "completado" || Boolean(row.customStatus?.closes);
  const rank = closed ? 2 : due !== null && due < today ? 0 : 1;
  return ["r", rank, due ?? DATE_LAST, row.id];
}

/** A cursor of the "retraso" order; anything else is INVALID. */
function decodeRetrasoCursor(cursor: string): TaskRetrasoSortKey {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw new Error("INVALID: cursor");
  }
  const ok =
    Array.isArray(value) &&
    value.length === 4 &&
    value[0] === "r" &&
    Number.isInteger(value[1]) &&
    typeof value[2] === "string" &&
    ISO_DATE_RE.test(value[2]) &&
    typeof value[3] === "string" &&
    UUID_RE.test(value[3]);
  if (!ok) throw new Error("INVALID: cursor");
  return value as TaskRetrasoSortKey;
}

// ── Column sorts (task table headers, #1044) ────────────────────────────────

/** One value of a column sort key, as `json_build_array` returns it. */
type ColumnSortValue = number | string;

/** One part of a column sort key: its SQL, the type its cursor value casts to, and whether it ignores the direction. */
type ColumnSortPart = { expr: SQL; cast: "int" | "text" | "date" | "uuid"; fixed?: boolean };

/** Sorts a nullable value: 0 for a value, 1 for none; always ascending, so empty values come last both ways. */
const nullsLastFlag = (value: SQL | SQLWrapper): ColumnSortPart => ({
  expr: sql`(case when ${value} is null then 1 else 0 end)`,
  cast: "int",
  fixed: true,
});

/** Live subtasks of the row (as `subtaskCount`: not deleted, not archived). */
const subtaskCountSql = (): SQL =>
  sql`(select count(*)::int from core.tasks st where st.parent_task_id = ${tasks.id} and st.deleted_at is null and not st.archived)`;

/**
 * The key of a column sort (every column but "etapa" and "retraso" asc,
 * which keep their own cursors): optional null flag, the value, then `id`.
 * The value of an empty row is coalesced so comparisons never see null; the
 * flag already puts it last.
 */
export function columnSortParts(column: TaskSortColumn, today?: string): ColumnSortPart[] {
  const id: ColumnSortPart = { expr: sql`${tasks.id}`, cast: "uuid" };
  switch (column) {
    case "titulo":
      return [{ expr: sql`lower(${tasks.title})`, cast: "text" }, id];
    case "etapa":
      return [nullsLastFlag(workflows.sortOrder), { expr: sql`coalesce(${workflows.sortOrder}, 0)`, cast: "int" }, id];
    case "fase":
      return [nullsLastFlag(workflowPhases.sortOrder), { expr: sql`coalesce(${workflowPhases.sortOrder}, 0)`, cast: "int" }, id];
    case "responsable":
      return [nullsLastFlag(staff.name), { expr: sql`lower(coalesce(${staff.name}, ''))`, cast: "text" }, id];
    case "estatus":
      return [
        {
          expr: sql`(case ${tasks.status} when 'pendiente' then 0 when 'en_proceso' then 1 when 'bloqueado' then 2 else 3 end)`,
          cast: "int",
        },
        id,
      ];
    case "vence":
      return [nullsLastFlag(taskDueSql()), { expr: sql`coalesce(${taskDueSql()}, '1970-01-01'::date)`, cast: "date" }, id];
    case "prioridad":
      return [{ expr: sql`(case ${tasks.priority} when 'alta' then 0 when 'media' then 1 else 2 end)`, cast: "int" }, id];
    case "subtareas":
      return [{ expr: subtaskCountSql(), cast: "int" }, id];
    case "retraso":
      return [
        { expr: sql`(case when ${overdueTaskSql(today)} then 0 when ${openTaskSql()} then 1 else 2 end)`, cast: "int" },
        nullsLastFlag(taskDueSql()),
        { expr: sql`coalesce(${taskDueSql()}, '1970-01-01'::date)`, cast: "date" },
        id,
      ];
  }
}

const directed = (part: ColumnSortPart, dir: TaskSortDir): "asc" | "desc" => (part.fixed ? "asc" : dir);

/** ORDER BY of a column sort. */
function columnSortOrderBy(parts: ColumnSortPart[], dir: TaskSortDir): SQL[] {
  return parts.map((p) => sql`${p.expr} ${sql.raw(directed(p, dir))}`);
}

/** Rows strictly after the cursor in a column sort (each part in its own direction). */
function afterColumnCursor(parts: ColumnSortPart[], dir: TaskSortDir, values: ColumnSortValue[]): SQL {
  const value = (i: number) => sql`${values[i]}::${sql.raw(parts[i]!.cast)}`;
  const branches = parts.map((part, i) => {
    const op = directed(part, dir) === "asc" ? sql`>` : sql`<`;
    const equal = parts.slice(0, i).map((p, j) => sql`${p.expr} = ${value(j)}`);
    return sql`(${sql.join([...equal, sql`${part.expr} ${op} ${value(i)}`], sql` and `)})`;
  });
  return sql`(${sql.join(branches, sql` or `)})`;
}

/** Cursor of a column sort: the column, the direction and the last row's key. */
type ColumnSortCursor = ["s", TaskSortColumn, TaskSortDir, ...ColumnSortValue[]];

export function encodeColumnSortCursor(column: TaskSortColumn, dir: TaskSortDir, values: ColumnSortValue[]): string {
  const key: ColumnSortCursor = ["s", column, dir, ...values];
  return Buffer.from(JSON.stringify(key), "utf8").toString("base64url");
}

/**
 * The key values of a column sort cursor, checked against the column's
 * parts; INVALID when it is another order's cursor or malformed.
 */
export function decodeColumnSortCursor(cursor: string, column: TaskSortColumn, dir: TaskSortDir): ColumnSortValue[] {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw new Error("INVALID: cursor");
  }
  if (!Array.isArray(value) || value[0] !== "s" || value[1] !== column || value[2] !== dir) throw new Error("INVALID: cursor");
  const parts = columnSortParts(column);
  const values = value.slice(3) as unknown[];
  const ok =
    values.length === parts.length &&
    parts.every((part, i) => {
      const v = values[i];
      if (part.cast === "int") return Number.isInteger(v);
      if (part.cast === "date") return typeof v === "string" && ISO_DATE_RE.test(v);
      if (part.cast === "uuid") return typeof v === "string" && UUID_RE.test(v);
      return typeof v === "string" && v.length <= 2000;
    });
  if (!ok) throw new Error("INVALID: cursor");
  return values as ColumnSortValue[];
}

/**
 * One page of slim rows (`TaskListRow`) in a stable keyset order, with the
 * total that match the filters. `cursor` is the previous page's
 * `nextCursor`; null when there is no further page. Aggregates come from the
 * same statement, so only the page's tasks are read.
 *
 * `orderBy`:
 * - "etapa" (default): the board/list order (etapa, fase, manual order,
 *   commitment date, id; nulls last);
 * - "retraso" (Tareas Analítico): overdue tasks first by due date (most days
 *   late first), then the open ones by due date, then the closed ones; the
 *   due date is `coalesce(commitment, delivery)` and today is `filters.today`
 *   or today in America/Mexico_City;
 * - any other column (or "retraso" with `orderDir: "desc"`): the column's
 *   key in `orderDir` (default asc), empty values last both ways, `id` as
 *   the tie-break (`columnSortParts`, #1044).
 */
export async function listTasksPage(
  filters: TaskFilters,
  viewer: ViewerScope,
  opts: { cursor: string | null; limit: number; orderBy?: "etapa" | TaskSortColumn; orderDir?: TaskSortDir; columnKey?: string }
): Promise<TaskRowsPage> {
  const limit = Math.max(1, Math.floor(opts.limit));
  const dir: TaskSortDir = opts.orderDir ?? "asc";
  // "retraso" ascending keeps its own cursor (#988); every other column sort uses `columnSortParts` (#1044).
  const retraso = opts.orderBy === "retraso" && dir === "asc";
  const column = opts.orderBy && opts.orderBy !== "etapa" && !retraso ? opts.orderBy : null;
  const today = filters.today ?? todayInAppTimeZone();
  const parts = column ? columnSortParts(column, today) : null;
  let after: SQL | undefined;
  if (opts.cursor) {
    if (column && parts) after = afterColumnCursor(parts, dir, decodeColumnSortCursor(opts.cursor, column, dir));
    else if (retraso) after = afterRetrasoCursor(decodeRetrasoCursor(opts.cursor), today);
    else after = afterCursor(decodeTaskCursor(opts.cursor));
  }
  // One "today" for the order and the Mostrar filter.
  const f: TaskFilters = retraso || column ? { ...filters, today } : filters;
  let orderBy = pageOrderBy();
  if (parts) orderBy = columnSortOrderBy(parts, dir);
  else if (retraso) orderBy = retrasoSortExpressions(today).map((e) => sql`${e} asc`);
  const rows = await selectTaskList(f, viewer, true, {
    where: and(after, opts.columnKey ? sql`${boardColumnKey()} = ${opts.columnKey}` : undefined),
    orderBy,
    limit: limit + 1,
    withTotal: true,
    ...(parts ? { sortValues: parts.map((p) => p.expr) } : {}),
    subtasks: { filters: f },
  });
  const pageRows = rows.slice(0, limit);
  const last = pageRows.at(-1);
  // With a cursor, `count(*) over ()` counts only the rows after it: the total is the rows before plus those.
  let total = rows[0]?.pageTotal ?? 0;
  if (opts.cursor) total = await countTasksMatching(f, viewer, opts.columnKey);
  let nextCursor: string | null = null;
  if (rows.length > limit && last) {
    if (column && last.sortValues) nextCursor = encodeColumnSortCursor(column, dir, last.sortValues);
    else if (retraso) nextCursor = Buffer.from(JSON.stringify(retrasoSortKey(last.item, today)), "utf8").toString("base64url");
    else nextCursor = encodeTaskCursor(last.sortKey);
  }
  return withSubtaskInfo(pageRows, { nextCursor, total }, f, viewer, opts);
}

// ── Subtasks of the listed tasks (#1047) ────────────────────────────────────

/** The children order: due date (`coalesce(commitment, delivery)`, nulls last), then creation, then id. */
function childOrder(): SQL[] {
  return [sql`${taskDueSql()} asc nulls last`, asc(tasks.createdAt), asc(tasks.id)];
}

/** A `json_agg` of ids (a string from some drivers), `[]` for none. */
function jsonIds(value: string[] | string | null): string[] {
  if (value === null) return [];
  return typeof value === "string" ? (JSON.parse(value) as string[]) : value;
}

/**
 * Every parent's live children (deleted and archived ones left out, as
 * `subtaskCount`) grouped as a derived table: the ids in the children order,
 * the open ones, and the ids matching `f` (a `topLevelOnly` list's context
 * children). Its `tasks` is the child, so `rowFilters` reads the child.
 */
function subtaskInfoAggregate(f: TaskFilters, viewer: ViewerScope) {
  const order = sql.join(childOrder(), sql`, `);
  return db
    .select({
      parentId: sql<string>`${tasks.parentTaskId}`.as("info_parent_id"),
      ids: sql<string[] | string>`json_agg(${tasks.id} order by ${order})`.as("info_subtask_ids"),
      open: sql<number>`(count(*) filter (where ${openTaskSql()}))::int`.as("info_subtask_open"),
      matched: f.topLevelOnly
        ? sql<string[] | string | null>`json_agg(${tasks.id} order by ${order}) filter (where ${rowFilters(f, viewer)})`.as(
            "info_subtask_matched"
          )
        : sql<null>`null`.as("info_subtask_matched"),
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(workflowPhases, eq(workflowPhases.id, tasks.phaseId))
    .leftJoin(projectSpaces, eq(projectSpaces.id, tasks.spaceId))
    .where(and(sql`${tasks.parentTaskId} is not null`, isNull(tasks.deletedAt), eq(tasks.archived, false)))
    .groupBy(tasks.parentTaskId)
    .as("subtask_info");
}

/**
 * The page with each row's `subtaskIds` and `subtaskOpenCount`, with
 * `topLevelOnly` the `matchedSubtaskIds` of a parent shown only as the
 * context of matching children, and the `subtaskTotal` of every matching
 * task (from the page statement; one count more after a cursor).
 */
async function withSubtaskInfo(
  rows: Awaited<ReturnType<typeof selectTaskList>>,
  page: Omit<TaskRowsPage, "rows">,
  f: TaskFilters,
  viewer: ViewerScope,
  opts: { cursor: string | null; columnKey?: string }
): Promise<TaskRowsPage> {
  let subtaskTotal: number | undefined;
  if (f.topLevelOnly) {
    subtaskTotal = opts.cursor
      ? await countSubtasksOfMatching(f, viewer, opts.columnKey)
      : (rows[0]?.subtasks?.pageTotal ?? 0);
  }
  const out = rows.map((r) => {
    const row: TaskListRow = toTaskListRow(r);
    if (!r.subtasks) return row;
    row.subtaskIds = r.subtasks.ids;
    row.subtaskOpenCount = r.subtasks.open;
    if (f.topLevelOnly && r.subtasks.matched.length > 0) row.matchedSubtaskIds = r.subtasks.matched;
    return row;
  });
  return { ...page, rows: out, ...(subtaskTotal !== undefined ? { subtaskTotal } : {}) };
}

/** The live children (deleted and archived ones left out, as `subtaskCount`) of every task matching `f`. */
async function countSubtasksOfMatching(f: TaskFilters, viewer: ViewerScope, columnKey?: string): Promise<number> {
  const child = alias(tasks, "counted_child");
  const parents = db
    .select({ id: tasks.id })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(workflowPhases, eq(workflowPhases.id, tasks.phaseId))
    .leftJoin(projectSpaces, eq(projectSpaces.id, tasks.spaceId))
    .leftJoin(taskStatuses, and(eq(taskStatuses.id, tasks.customStatusId), isNull(taskStatuses.deletedAt)))
    .where(and(whereFilters(f, viewer), columnKey ? sql`${boardColumnKey()} = ${columnKey}` : undefined));
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(child)
    .where(and(inArray(child.parentTaskId, parents), isNull(child.deletedAt), eq(child.archived, false)));
  return Number(row?.n ?? 0);
}

/** COUNT(*) of the tasks matching the filters (and the board column). */
async function countTasksMatching(filters: TaskFilters, viewer: ViewerScope, columnKey?: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(workflows, eq(workflows.id, tasks.workflowId))
    .leftJoin(workflowPhases, eq(workflowPhases.id, tasks.phaseId))
    .leftJoin(projectSpaces, eq(projectSpaces.id, tasks.spaceId))
    .leftJoin(taskStatuses, and(eq(taskStatuses.id, tasks.customStatusId), isNull(taskStatuses.deletedAt)))
    .where(and(whereFilters(filters, viewer), columnKey ? sql`${boardColumnKey()} = ${columnKey}` : undefined));
  return Number(row?.n ?? 0);
}

export type BoardColumnPage = { rows: TaskListRow[]; total: number; nextCursor: string | null };

/**
 * The board (#919): the first `perColumn` rows of every column with its
 * total, in one statement (`ROW_NUMBER() OVER (PARTITION BY column)`).
 * `columnKeys` are every column of the status catalog (the base statuses and
 * `custom:<id>` per configured custom status): each is present, with
 * `total: 0` and no rows when nothing matches. A column the catalog doesn't
 * list but a task sits in is added too. Open and closed tasks alike; archived
 * ones never (the default `archived: false`).
 */
export async function listBoardColumns(
  filters: TaskFilters,
  viewer: ViewerScope,
  perColumn: number,
  columnKeys: readonly string[] = ["pendiente", "en_proceso", "completado", "bloqueado"]
): Promise<Record<string, BoardColumnPage>> {
  const limit = Math.max(1, Math.floor(perColumn));
  const rows = await selectTaskList({ ...filters, archived: false }, viewer, true, {
    ranked: { subquery: rankedBoardSubquery({ ...filters, archived: false }, viewer), perColumn: limit + 1 },
    orderBy: pageOrderBy(),
  });
  const out: Record<string, BoardColumnPage> = {};
  for (const key of columnKeys) out[key] = { rows: [], total: 0, nextCursor: null };
  const byColumn = new Map<string, typeof rows>();
  for (const r of rows) {
    const key = r.columnKey ?? r.item.status;
    const list = byColumn.get(key) ?? [];
    list.push(r);
    byColumn.set(key, list);
  }
  for (const [key, list] of byColumn) {
    const page = list.slice(0, limit);
    const last = page.at(-1);
    out[key] = {
      rows: page.map(toTaskListRow),
      total: list[0]?.columnTotal ?? 0,
      nextCursor: list.length > limit && last ? encodeTaskCursor(last.sortKey) : null,
    };
  }
  return out;
}

export type TaskFacets = {
  total: number;
  byEtapa: Record<string, number>;
  /** `open` / `overdue`: the project's open and overdue tasks in the selected etapa, for the Proyecto dropdown (#1045). */
  projects: { id: string; name: string; count: number; open?: number; overdue?: number }[];
  /** "Mostrar" counts: the tasks in the selected etapa and project with each choice (they ignore `mostrar`). */
  mostrar?: { todas: number; abiertas: number; en_retraso: number };
  /** The tasks in that scope the viewer manages. */
  mine?: number;
};

/**
 * The Tareas chip counts and Proyecto options in one `GROUP BY workflow_id,
 * project_id`, from `filters` without their etapa and proyecto (so picking a
 * chip or a project never hides the other choices), exactly as the client
 * computed them from every task:
 * - `total` ("Todas") and `byEtapa` (per etapa key): the tasks in the selected
 *   project (`scope.projectId`), any etapa;
 * - `projects`: the projects with tasks in the selected etapa
 *   (`scope.workflowKey`), any project, by name, with their open and overdue
 *   tasks; the selected projects are kept even when the etapa leaves them
 *   with no task.
 *
 * Several projects (`scope.projectIds`, the Proyecto multi-select) count as
 * the selection the same way one does.
 */
export async function taskFacets(
  filters: TaskFilters,
  viewer: ViewerScope,
  scope: { workflowKey: string | null; projectId: string | null; projectIds?: string[] } = { workflowKey: null, projectId: null }
): Promise<TaskFacets> {
  const base: TaskFilters = { ...filters, workflowId: undefined, projectId: undefined, projectIds: undefined, mostrar: undefined };
  const selected = new Set([...(scope.projectId ? [scope.projectId] : []), ...(scope.projectIds ?? [])]);
  // With `topLevelOnly` a parent also counts through its matching subtasks, as the list shows it (#1047).
  const counted = (extra: TaskFilters, own: SQL): SQL => (base.topLevelOnly ? matchesWithSubtasks({ ...base, ...extra }, viewer) : own);
  const ownShown = mostrarCondition(filters.mostrar, filters.today);
  const shown = ownShown ? counted({ mostrar: filters.mostrar }, ownShown) : undefined;
  const groups = await db
    .select({
      workflowKey: workflows.key,
      projectId: tasks.projectId,
      projectName: projects.name,
      count: shown ? sql<number>`(count(*) filter (where ${shown}))::int` : sql<number>`count(*)::int`,
      all: sql<number>`count(*)::int`,
      open: sql<number>`(count(*) filter (where ${counted({ mostrar: "abiertas" }, openTaskSql())}))::int`,
      overdue: sql<number>`(count(*) filter (where ${counted({ mostrar: "en_retraso" }, overdueTaskSql(filters.today))}))::int`,
      mine: viewer.staffId
        ? sql<number>`(count(*) filter (where ${counted(
            { mostrar: filters.mostrar, managerId: viewer.staffId },
            sql`${ownShown ?? sql`true`} and ${tasks.managerId} = ${viewer.staffId}`
          )}))::int`
        : sql<number>`0`,
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(workflows, eq(workflows.id, tasks.workflowId))
    .leftJoin(workflowPhases, eq(workflowPhases.id, tasks.phaseId))
    .leftJoin(projectSpaces, eq(projectSpaces.id, tasks.spaceId))
    .where(whereFilters(base, viewer))
    .groupBy(tasks.workflowId, workflows.key, tasks.projectId, projects.name);

  let total = 0;
  let mine = 0;
  const byEtapa: Record<string, number> = {};
  const mostrar = { todas: 0, abiertas: 0, en_retraso: 0 };
  const projectCounts = new Map<string, { id: string; name: string; count: number; open: number; overdue: number }>();
  for (const g of groups) {
    const count = Number(g.count);
    const isSelected = selected.has(g.projectId);
    const inProject = selected.size === 0 || isSelected;
    const inEtapa = scope.workflowKey === null || g.workflowKey === scope.workflowKey;
    if (inProject) {
      total += count;
      if (g.workflowKey) byEtapa[g.workflowKey] = (byEtapa[g.workflowKey] ?? 0) + count;
    }
    if (inProject && inEtapa) {
      mostrar.todas += Number(g.all);
      mostrar.abiertas += Number(g.open);
      mostrar.en_retraso += Number(g.overdue);
      mine += Number(g.mine);
    }
    // A project the Mostrar choice leaves without tasks drops out of the options (the selected one stays).
    if ((inEtapa && count > 0) || isSelected) {
      const entry = projectCounts.get(g.projectId) ?? { id: g.projectId, name: g.projectName, count: 0, open: 0, overdue: 0 };
      if (inEtapa) {
        entry.count += count;
        entry.open += Number(g.open);
        entry.overdue += Number(g.overdue);
      }
      projectCounts.set(g.projectId, entry);
    }
  }
  const projectsOut = [...projectCounts.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
  return { total, byEtapa, projects: projectsOut, mostrar, mine };
}

/**
 * Open tasks `staffId` manages or supports, as `listMyTasks(staffId, {}, viewer)`
 * filtered by `isTaskClosed` would count them, with one COUNT(*).
 */
export async function countOpenTasksFor(staffId: string, viewer: ViewerScope): Promise<number> {
  const kind = viewer.isAdmin ? ALL_TASK_KINDS : undefined;
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(taskStatuses, and(eq(taskStatuses.id, tasks.customStatusId), isNull(taskStatuses.deletedAt)))
    .where(
      and(
        whereFilters({ kind, involvesStaffId: staffId }, viewer),
        // isTaskClosed: completado, or a live custom status that closes.
        ne(tasks.status, "completado"),
        sql`coalesce(${taskStatuses.closes}, false) = false`
      )
    );
  return row?.n ?? 0;
}

/**
 * Whether the project has a task without an etapa the viewer can see (admin
 * tasks aside, as the list kinds): one statement, one row, no task read. The
 * ficha's "Asignar etapa".
 */
export async function hasProjectTaskWithoutEtapa(projectId: string, viewer: ViewerScope): Promise<boolean> {
  const rows = await db
    .select({ id: tasks.id })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(whereFilters({ projectId, withoutWorkflow: true }, viewer))
    .limit(1);
  return rows.length > 0;
}

/** Open admin tasks (or all with `includeClosed`), by commitment date then project name (BE §8.6). */
export async function listAdminTasks(filters: AdminTaskFilters = {}): Promise<TaskListItem[]> {
  // Administrators only: the action refuses everyone else before this runs.
  const rows = await listTasks({ kind: "admin", projectId: filters.projectId, archived: false }, UNSCOPED_VIEWER);
  const visible = filters.includeClosed ? rows : rows.filter((t) => !isClosedTask(t));
  return visible.sort(compareAdminTasks);
}

/** Closed: completado, or a custom status that closes (closing statuses keep `completado` underneath). */
function isClosedTask(t: TaskListItem): boolean {
  return t.status === "completado" || Boolean(t.customStatus?.closes);
}

/** By commitment date (no date last), then project name, then title. */
export function compareAdminTasks(
  a: Pick<TaskListItem, "commitmentDate" | "title" | "project">,
  b: Pick<TaskListItem, "commitmentDate" | "title" | "project">
): number {
  if (a.commitmentDate !== b.commitmentDate) {
    if (!a.commitmentDate) return 1;
    if (!b.commitmentDate) return -1;
    return a.commitmentDate < b.commitmentDate ? -1 : 1;
  }
  const byProject = a.project.name.localeCompare(b.project.name, "es");
  if (byProject !== 0) return byProject;
  return a.title.localeCompare(b.title, "es");
}

/** Manager plus support ids, without nulls or repeats. */
function assigneeIds(managerId: string | null | undefined, supportIds: readonly string[] | undefined): string[] {
  return [...new Set([...(managerId ? [managerId] : []), ...(supportIds ?? [])])];
}

/** ASSIGNEE_NOT_ADMIN unless every id is an administrator (BE §9.5). No-op for an empty list. */
async function requireAdminAssignees(staffIds: string[]): Promise<void> {
  if (staffIds.length === 0) return;
  await db.transaction((tx) => assertAdminAssignees(tx, staffIds));
}

/** A `kind = 'admin'` task; administrator assignees only (ASSIGNEE_NOT_ADMIN); NOT_FOUND (project). */
export async function createAdminTask(input: AdminTaskInput, actorId: string): Promise<TaskDetail> {
  return insertAdminTask(input, actorId, null);
}

async function insertAdminTask(
  input: AdminTaskInput,
  actorId: string,
  parentTaskId: string | null
): Promise<TaskDetail> {
  const title = input.title.trim();
  if (!title) throw new Error("TASK_TITLE_REQUIRED");
  const supportIds = [...new Set(input.supportIds ?? [])];

  const id = await db.transaction(async (tx) => {
    const [project] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, input.projectId), isNull(projects.deletedAt)))
      .limit(1);
    if (!project) throw flowError("NOT_FOUND");

    await assertAdminAssignees(tx, assigneeIds(input.managerId, supportIds));

    const [row] = await tx
      .insert(tasks)
      .values({
        projectId: input.projectId,
        parentTaskId,
        kind: "admin",
        templateId: null,
        workflowId: null,
        phaseId: null,
        spaceId: null,
        title,
        notes: clean(input.notes),
        createdById: actorId,
        managerId: input.managerId ?? null,
        priority: input.priority ?? "media",
        commitmentDate: clean(input.commitmentDate),
        reviewDate: clean(input.reviewDate),
        deliveryDate: clean(input.deliveryDate),
      })
      .returning({ id: tasks.id });

    if (supportIds.length > 0) {
      await tx.insert(taskSupport).values(supportIds.map((staffId) => ({ taskId: row.id, staffId })));
    }
    await recordChanges(
      {
        entity: "task",
        entityId: row.id,
        actorId,
        before: { created: null },
        after: { created: title },
        fields: ["created"],
      },
      tx
    );
    return row.id;
  });

  return (await getTask(id))!;
}

/**
 * Guard for task-scoped reads and writes (BE §12): an admin task is invisible
 * to non-admins. Throws FORBIDDEN for them (reads map it to null / []).
 */
export async function assertTaskVisible(taskId: string, viewer: ViewerScope): Promise<void> {
  if (viewer.isAdmin) return;
  const [row] = await db.select({ kind: tasks.kind }).from(tasks).where(eq(tasks.id, taskId)).limit(1);
  // A missing task is left to the caller's own NOT_FOUND handling.
  if (row?.kind === "admin") throw flowError("FORBIDDEN");
}

/** False when the task is an admin task and the viewer isn't admin (reads return null / [] then). */
export async function isTaskVisible(taskId: string, viewer: ViewerScope): Promise<boolean> {
  try {
    await assertTaskVisible(taskId, viewer);
    return true;
  } catch {
    return false;
  }
}

/** The task a link belongs to, or null; lets the actions guard link-scoped calls. */
export async function taskLinkTaskId(linkId: string): Promise<string | null> {
  const [row] = await db.select({ taskId: taskLinks.taskId }).from(taskLinks).where(eq(taskLinks.id, linkId)).limit(1);
  return row?.taskId ?? null;
}

/**
 * Tasks where the staff member is manager or support (Mis tareas, calendar
 * feed, Google Calendar sync). An administrator also gets their own admin
 * tasks; nobody else gets any (BE §7.5, §8.8).
 */
export async function listMyTasks(staffId: string, filters: TaskFilters, viewer: ViewerScope): Promise<TaskListItem[]> {
  const kind = filters.kind ?? (viewer.isAdmin ? ALL_TASK_KINDS : undefined);
  return listTasks({ ...filters, kind, involvesStaffId: staffId }, viewer);
}

/** Every kind: getTask finds admin tasks too; the actions decide who may see them (BE §12). */
const ALL_TASK_KINDS: TaskKind[] = ["workflow", "usuario", "admin"];

/**
 * Unscoped detail (every kind, client name included), for mutation results:
 * the action guards the task with `assertTaskVisible` and scopes the DTO with
 * `scopeTaskDto`. Reads for a viewer go through `getTaskForViewer`.
 */
export async function getTask(id: string): Promise<TaskDetail | null> {
  const [item] = await listTasks({ archived: undefined, search: undefined, kind: ALL_TASK_KINDS }, UNSCOPED_VIEWER).then(
    (all) => all.filter((t) => t.id === id)
  );
  const base =
    item ??
    (await listTasks({ archived: true, kind: ALL_TASK_KINDS }, UNSCOPED_VIEWER).then((all) =>
      all.find((t) => t.id === id)
    ));
  if (!base) return null;

  const [creator] = await db
    .select({ id: staff.id, name: staff.name })
    .from(staff)
    .where(eq(staff.id, base.createdById));
  const checklist = await db
    .select()
    .from(taskChecklistItems)
    .where(eq(taskChecklistItems.taskId, id))
    .orderBy(asc(taskChecklistItems.sortOrder));
  const history = await listHistory("task", id);
  const attachments = await listTaskAttachments(id);
  const links = await listTaskLinks(id);

  return {
    ...base,
    createdBy: creator ?? { id: base.createdById, name: "" },
    checklistItems: checklist.map(toChecklistItem),
    attachments,
    links,
    history,
  };
}

/** Task detail for `viewer`: null for an admin task unless the viewer is admin; client name scoped (BE §7.5). */
export async function getTaskForViewer(id: string, viewer: ViewerScope): Promise<TaskDetail | null> {
  const detail = await getTask(id);
  if (!detail) return null;
  if (detail.kind === "admin" && !viewer.isAdmin) return null;
  return scopeTaskDto(detail, viewer);
}

async function loadLiveTask(id: string): Promise<TaskRow> {
  const [row] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)))
    .limit(1);
  if (!row) throw new Error("TASK_NOT_FOUND");
  return row;
}

/**
 * A user task on a project, in an etapa (`workflowId` required: INVALID when
 * missing or not a live etapa), optionally in one of its fases
 * (PHASE_MISMATCH) and one of the project's espacios (SPACE_MISMATCH). Never
 * writes `project_stages`: only startEtapa starts an etapa (BE §7.5).
 */
export async function createUserTask(input: UserTaskInput, actorId: string): Promise<TaskDetail> {
  if (!input.workflowId) throw flowError("INVALID", "workflowId");
  return insertUserTask(input, actorId, null);
}

/** Throws INVALID unless `workflowId` is a live (not deleted) etapa. */
async function assertLiveWorkflow(workflowId: string): Promise<void> {
  const [row] = await db
    .select({ id: workflows.id })
    .from(workflows)
    .where(and(eq(workflows.id, workflowId), isNull(workflows.deletedAt)))
    .limit(1);
  if (!row) throw flowError("INVALID", "workflowId");
}

async function insertUserTask(
  input: UserTaskInput,
  actorId: string,
  parentTaskId: string | null
): Promise<TaskDetail> {
  if (!input.projectId) throw new Error("TASK_PROJECT_REQUIRED");
  const title = input.title.trim();
  if (!title) throw new Error("TASK_TITLE_REQUIRED");
  const workflowId = input.workflowId ?? null;
  const phaseId = input.phaseId ?? null;
  const spaceId = input.spaceId ?? null;
  // A subtask takes its parent's etapa and fase as they are (the FK already ties them).
  if (workflowId && !parentTaskId) await assertLiveWorkflow(workflowId);
  if (phaseId && !parentTaskId) {
    // A fase needs an etapa (tasks_phase_needs_workflow_check).
    if (!workflowId) throw flowError("PHASE_MISMATCH");
    await assertPhaseInWorkflow(db, phaseId, workflowId);
  }
  if (spaceId) await assertSpaceInProject(db, spaceId, input.projectId);

  const [row] = await db
    .insert(tasks)
    .values({
      projectId: input.projectId,
      parentTaskId,
      kind: "usuario",
      templateId: null,
      workflowId,
      phaseId,
      spaceId,
      title,
      notes: clean(input.notes),
      createdById: actorId,
      managerId: input.managerId ?? null,
      priority: input.priority ?? "media",
      commitmentDate: clean(input.commitmentDate),
      reviewDate: clean(input.reviewDate),
      deliveryDate: clean(input.deliveryDate),
    })
    .returning();

  if (input.supportIds && input.supportIds.length > 0) {
    await setTaskSupport(row.id, input.supportIds, actorId, { silent: true });
  }
  await recordChanges({
    entity: "task",
    entityId: row.id,
    actorId,
    before: { created: null },
    after: { created: title },
    fields: ["created"],
  });
  return (await getTask(row.id))!;
}

/**
 * The live parent a subtask would hang from, or an error: TASK_NOT_FOUND when
 * the parent (or its project) is missing or deleted, TASK_NESTED when the
 * parent is itself a subtask of a live task. A child whose parent was
 * soft-deleted behaves as top-level, so it can take subtasks.
 */
export async function loadSubtaskParent(parentId: string): Promise<TaskRow> {
  const [row] = await db
    .select({ task: tasks })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(eq(tasks.id, parentId), isNull(tasks.deletedAt), isNull(projects.deletedAt)))
    .limit(1);
  if (!row) throw new Error("TASK_NOT_FOUND");
  const parent = row.task;
  if (parent.parentTaskId) {
    const [grandparent] = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.id, parent.parentTaskId), isNull(tasks.deletedAt)))
      .limit(1);
    if (grandparent) throw new Error("TASK_NESTED");
  }
  return parent;
}

/**
 * A `usuario` child task with the parent's project, etapa and fase; `spaceId`
 * allowed (must be an espacio of the project). One level only.
 */
export async function createSubtask(parentId: string, input: SubtaskInput, actorId: string): Promise<TaskDetail> {
  const parent = await loadSubtaskParent(parentId);
  // An admin parent makes an admin child: no etapa, fase or espacio; administrator assignees only.
  if (parent.kind === "admin") {
    return insertAdminTask(
      {
        projectId: parent.projectId,
        title: input.title,
        notes: input.notes,
        managerId: input.managerId,
        supportIds: input.supportIds,
        priority: input.priority,
        commitmentDate: input.commitmentDate,
        reviewDate: input.reviewDate,
        deliveryDate: input.deliveryDate,
      },
      actorId,
      parent.id
    );
  }
  return insertUserTask(
    { ...input, projectId: parent.projectId, workflowId: parent.workflowId, phaseId: parent.phaseId },
    actorId,
    parent.id
  );
}

/**
 * The live children of each parent as full table rows (#1047/#1048), in
 * the children order (due date, then creation), in ONE statement for every
 * parent (no N+1). A parent without visible children maps to `[]`.
 */
export async function listTaskChildren(
  parentIds: string[],
  viewer: ViewerScope
): Promise<Map<string, TaskListRow[]>> {
  const out = new Map<string, TaskListRow[]>(parentIds.map((id) => [id, []]));
  if (parentIds.length === 0) return out;
  // Only parents the viewer can see: a live one, admin tasks for administrators only.
  const parent = alias(tasks, "visible_parent");
  const visibleParents = db
    .select({ id: parent.id })
    .from(parent)
    .where(and(inArray(parent.id, parentIds), isNull(parent.deletedAt), viewer.isAdmin ? undefined : ne(parent.kind, "admin")));
  const rows = await selectTaskList({ kind: viewer.isAdmin ? ALL_TASK_KINDS : undefined }, viewer, true, {
    where: inArray(tasks.parentTaskId, visibleParents),
    orderBy: childOrder(),
  });
  for (const r of rows) {
    const list = r.item.parentTaskId ? out.get(r.item.parentTaskId) : undefined;
    if (list) list.push(toTaskListRow(r));
  }
  return out;
}

/** Live (not deleted, not archived) child tasks of `parentId`, in list order. */
export async function listSubtasks(parentId: string, viewer: ViewerScope): Promise<TaskRef[]> {
  const rows = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      status: tasks.status,
      managerId: tasks.managerId,
      managerName: staff.name,
      commitmentDate: tasks.commitmentDate,
    })
    .from(tasks)
    .leftJoin(staff, eq(staff.id, tasks.managerId))
    .where(
      and(
        eq(tasks.parentTaskId, parentId),
        isNull(tasks.deletedAt),
        eq(tasks.archived, false),
        viewer.isAdmin ? undefined : ne(tasks.kind, "admin")
      )
    )
    .orderBy(sql`${tasks.sortOrder} is null`, asc(tasks.sortOrder), asc(tasks.commitmentDate), asc(tasks.title));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status,
    managerId: r.managerId ?? null,
    managerName: r.managerName ?? null,
    commitmentDate: r.commitmentDate ?? null,
  }));
}

/**
 * Etapa, fase and espacio rules of updateTask (BE §7.5, #1022):
 * - `workflowId` on a usuario task: setting an etapa on a task without one is
 *   open to task writers; changing an existing etapa needs `canMoveEtapa`
 *   (admins) → `FORBIDDEN: task etapa change`. Clearing it, an unknown or
 *   deleted etapa, or a workflow task (tied to its template's etapa) →
 *   INVALID. Sending the current etapa again is a no-op.
 * - A move clears `phaseId` unless the same patch sets a fase of the new
 *   etapa (a fase belongs to exactly one etapa, so the old one never fits).
 * - `phaseId` must be a fase of the task's etapa (the new one when set in the
 *   same patch) → PHASE_MISMATCH; null clears it.
 * - `spaceId` must be an espacio of the task's project → SPACE_MISMATCH.
 * - On an admin task, `phaseId` / `spaceId` / `workflowId` → ADMIN_TASK.
 *
 * Returns the etapa the task left when it moved, else null.
 */
async function applyFlowPatch(
  before: TaskRow,
  patch: TaskPatch,
  set: Partial<TaskRow>,
  canMoveEtapa: boolean
): Promise<string | null> {
  const isAdmin = before.kind === "admin";
  if (isAdmin && (patch.phaseId || patch.spaceId || patch.workflowId)) throw flowError("ADMIN_TASK");

  let workflowId = before.workflowId;
  let movedFrom: string | null = null;
  if (patch.workflowId !== undefined && patch.workflowId !== before.workflowId) {
    if (isAdmin || before.kind !== "usuario" || !patch.workflowId) throw flowError("INVALID", "workflowId");
    if (before.workflowId && !canMoveEtapa) throw new Error(TASK_ETAPA_CHANGE_FORBIDDEN);
    await assertLiveWorkflow(patch.workflowId);
    set.workflowId = patch.workflowId;
    workflowId = patch.workflowId;
    if (before.workflowId) {
      movedFrom = before.workflowId;
      if (patch.phaseId === undefined) set.phaseId = null;
    }
  }

  if (patch.phaseId !== undefined) {
    if (patch.phaseId) {
      if (!workflowId) throw flowError("PHASE_MISMATCH");
      await assertPhaseInWorkflow(db, patch.phaseId, workflowId);
    }
    set.phaseId = patch.phaseId || null;
  }

  if (patch.spaceId !== undefined) {
    if (patch.spaceId) await assertSpaceInProject(db, patch.spaceId, before.projectId);
    set.spaceId = patch.spaceId || null;
  }
  return movedFrom;
}

/**
 * Admin task rules on a patch (BE §7.5): no fase, espacio or etapa
 * (`ADMIN_TASK`) and an administrator manager (`ASSIGNEE_NOT_ADMIN`).
 * Clearing one of them (null) is a no-op.
 */
async function assertAdminTaskPatch(patch: TaskPatch): Promise<void> {
  if (patch.phaseId || patch.spaceId || patch.workflowId) throw flowError("ADMIN_TASK");
  if (patch.managerId) await requireAdminAssignees([patch.managerId]);
}

/** History field of an etapa move; before/after hold the etapa names ("Movió la tarea de Diseño a Construcción"). */
const ETAPA_MOVE_HISTORY_FIELD = "etapa";

const TASK_FIELDS_BUT_ETAPA = TASK_TRACKED_FIELDS.filter((f) => f !== "workflowId");

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Name of each etapa id (deleted ones included: the history keeps the name it had). */
async function etapaNames(tx: Tx, ids: string[]): Promise<Map<string, string>> {
  const rows = await tx
    .select({ id: workflows.id, name: workflows.name })
    .from(workflows)
    .where(inArray(workflows.id, ids));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/**
 * An etapa move inside one transaction: the task row, its live usuario
 * subtasks (same etapa; a subtask on the parent's old fase follows the
 * parent's new fase, any other fase is cleared) and one history entry per
 * moved task with the etapa names instead of the raw `workflowId` change.
 */
async function moveTaskEtapa(
  before: TaskRow,
  set: Partial<TaskRow>,
  movedFrom: string,
  actorId: string
): Promise<void> {
  const toWorkflowId = set.workflowId!;
  await db.transaction(async (tx) => {
    const [after] = await tx.update(tasks).set(set).where(eq(tasks.id, before.id)).returning();
    // Workflow children stay: their template ties them to their etapa (tasks_template_fk).
    const children = (
      await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.parentTaskId, before.id), eq(tasks.kind, "usuario"), isNull(tasks.deletedAt)))
    ).filter((child) => child.workflowId !== toWorkflowId);
    const fromIds = children.map((c) => c.workflowId).filter((w): w is string => w !== null);
    const names = await etapaNames(tx, [...new Set([movedFrom, toWorkflowId, ...fromIds])]);
    const moveEvent = (entityId: string, fromId: string | null) =>
      tx.insert(historyEvents).values({
        entity: "task",
        entityId,
        kind: "cambio",
        actorId,
        field: ETAPA_MOVE_HISTORY_FIELD,
        beforeValue: fromId ? (names.get(fromId) ?? null) : null,
        afterValue: names.get(toWorkflowId) ?? null,
      });
    await recordChanges(
      { entity: "task", entityId: before.id, actorId, before, after: after!, fields: TASK_FIELDS_BUT_ETAPA },
      tx
    );
    await moveEvent(before.id, movedFrom);

    for (const child of children) {
      const phaseId = child.phaseId === before.phaseId ? after!.phaseId : null;
      const [moved] = await tx
        .update(tasks)
        .set({ workflowId: toWorkflowId, phaseId })
        .where(eq(tasks.id, child.id))
        .returning();
      await recordChanges(
        { entity: "task", entityId: child.id, actorId, before: child, after: moved!, fields: TASK_FIELDS_BUT_ETAPA },
        tx
      );
      await moveEvent(child.id, child.workflowId);
    }
  });
}

/** The live task's etapa id (null without one); TASK_NOT_FOUND when gone. */
export async function taskWorkflowId(id: string): Promise<string | null> {
  return (await loadLiveTask(id)).workflowId;
}

/** What a bulk change (#1040) checks per task: its kind, whether it's a subtask and which date "Vence" writes. TASK_NOT_FOUND when gone. */
export async function taskBulkFields(
  id: string
): Promise<{ kind: TaskRow["kind"]; parentTaskId: string | null; commitmentDate: string | null }> {
  const row = await loadLiveTask(id);
  return { kind: row.kind, parentTaskId: row.parentTaskId, commitmentDate: row.commitmentDate };
}

/**
 * `opts.canMoveEtapa`: the actor may change a task's existing etapa (admins,
 * #1022); without it such a patch is `FORBIDDEN: task etapa change`.
 */
export async function updateTask(
  id: string,
  patch: TaskPatch,
  actorId: string,
  opts: { canMoveEtapa?: boolean } = {}
): Promise<TaskDetail> {
  const before = await loadLiveTask(id);
  if (before.kind === "admin") await assertAdminTaskPatch(patch);
  const set: Partial<TaskRow> = {};
  if (patch.title !== undefined) set.title = patch.title.trim() || before.title;
  if (patch.notes !== undefined) set.notes = clean(patch.notes);
  const movedFrom = await applyFlowPatch(before, patch, set, opts.canMoveEtapa ?? false);
  if (patch.priority !== undefined) set.priority = patch.priority;
  if (patch.estimatedHours !== undefined) set.estimatedHours = patch.estimatedHours;
  // Picking a built-in status leaves any custom one.
  if (patch.status !== undefined) {
    set.status = patch.status;
    set.customStatusId = null;
    Object.assign(set, closedAtPatch(before, patch.status));
  }
  if (patch.managerId !== undefined) set.managerId = patch.managerId;
  if (patch.commitmentDate !== undefined) set.commitmentDate = clean(patch.commitmentDate);
  if (patch.reviewDate !== undefined) set.reviewDate = clean(patch.reviewDate);
  if (patch.deliveryDate !== undefined) set.deliveryDate = clean(patch.deliveryDate);

  if (movedFrom) {
    await moveTaskEtapa(before, set, movedFrom, actorId);
    return (await getTask(id))!;
  }

  // A patch that changes nothing (e.g. the current etapa sent again) writes nothing.
  const [after] =
    Object.keys(set).length > 0 ? await db.update(tasks).set(set).where(eq(tasks.id, id)).returning() : [before];
  await recordChanges({ entity: "task", entityId: id, actorId, before, after, fields: TASK_TRACKED_FIELDS });
  return (await getTask(id))!;
}

/** A status as a task takes it: a built-in one, or a custom one by id. */
export type TaskStatusTarget = { status: TaskStatus } | { customStatusId: string };

/** What an open subtask had before a parent's status change moved it (Deshacer puts it back). */
export type SubtaskStatusBefore = { id: string; status: TaskStatus; customStatusId: string | null };

/**
 * The open subtasks of the given parents (live, not archived, not
 * Completado) that a move to `target` would change, with the status each one
 * has now. Subtasks already in the target are left out.
 */
export async function listOpenSubtasksToMove(
  parentIds: readonly string[],
  target: TaskStatusTarget
): Promise<(SubtaskStatusBefore & { parentId: string })[]> {
  if (parentIds.length === 0) return [];
  const rows = await db
    .select({
      id: tasks.id,
      parentId: tasks.parentTaskId,
      status: tasks.status,
      customStatusId: tasks.customStatusId,
    })
    .from(tasks)
    .where(
      and(
        inArray(tasks.parentTaskId, [...parentIds]),
        isNull(tasks.deletedAt),
        eq(tasks.archived, false),
        ne(tasks.status, "completado")
      )
    )
    .orderBy(asc(tasks.createdAt));
  return rows
    .filter((r) =>
      "customStatusId" in target
        ? r.customStatusId !== target.customStatusId
        : !(r.status === target.status && r.customStatusId === null)
    )
    .map((r) => ({ id: r.id, parentId: r.parentId!, status: r.status, customStatusId: r.customStatusId }));
}

/**
 * Moves a task to a built-in status. A parent's open subtasks go with it
 * (same status, one history entry each) unless `opts.cascade` is false: the
 * bulk action moves them itself, one by one, under their own checks.
 */
export async function setTaskStatus(
  id: string,
  status: TaskStatus,
  actorId: string,
  opts: { cascade?: boolean } = {}
): Promise<TaskDetail> {
  const row = await updateTask(id, { status }, actorId);
  if (opts.cascade === false) return row;
  return (await cascadeToSubtasks(id, { status }, actorId)) ? ((await getTask(id)) ?? row) : row;
}

/** Moves each open subtask of `parentId` to `target`; true when any moved. */
async function cascadeToSubtasks(parentId: string, target: TaskStatusTarget, actorId: string): Promise<boolean> {
  const subtasks = await listOpenSubtasksToMove([parentId], target);
  for (const subtask of subtasks) {
    if ("customStatusId" in target) await setTaskCustomStatus(subtask.id, target.customStatusId, actorId, { cascade: false });
    else await setTaskStatus(subtask.id, target.status, actorId, { cascade: false });
  }
  return subtasks.length > 0;
}

/** Move a task into a custom status (see underlyingStatus for what `tasks.status` keeps). */
export async function setTaskCustomStatus(
  id: string,
  customStatusId: string,
  actorId: string,
  opts: { cascade?: boolean } = {}
): Promise<TaskDetail> {
  const before = await loadLiveTask(id);
  const [cs] = await db
    .select()
    .from(taskStatuses)
    .where(and(eq(taskStatuses.id, customStatusId), isNull(taskStatuses.deletedAt)))
    .limit(1);
  if (!cs) throw new Error("TASK_STATUS_NOT_FOUND");
  const [after] = await db
    .update(tasks)
    .set({ status: underlyingStatus(cs), customStatusId: cs.id, ...closedAtPatch(before, underlyingStatus(cs)) })
    .where(eq(tasks.id, id))
    .returning();
  await recordChanges({ entity: "task", entityId: id, actorId, before, after, fields: TASK_TRACKED_FIELDS });
  if (opts.cascade !== false) await cascadeToSubtasks(id, { customStatusId }, actorId);
  return (await getTask(id))!;
}

export async function assignTask(id: string, managerId: string | null, actorId: string): Promise<TaskDetail> {
  return updateTask(id, { managerId }, actorId);
}

export async function setTaskArchived(id: string, archived: boolean, actorId: string): Promise<TaskDetail> {
  const before = await loadLiveTask(id);
  const [after] = await db.update(tasks).set({ archived }).where(eq(tasks.id, id)).returning();
  await recordChanges({ entity: "task", entityId: id, actorId, before, after, fields: ["archived"] });
  return (await getTask(id))!;
}

/** How long a deleted task can still be restored (#1041). */
export const TASK_RESTORE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Soft delete. The live subtasks go with it, stamped with the same
 * `deleted_at` so `restoreTask` brings back exactly those. History stays;
 * the (project, template) slot is freed.
 */
export async function softDeleteTask(id: string, actorId: string): Promise<void> {
  await loadLiveTask(id);
  const deletedAt = new Date();
  await db.transaction(async (tx) => {
    const children = await tx
      .update(tasks)
      .set({ deletedAt })
      .where(and(eq(tasks.parentTaskId, id), isNull(tasks.deletedAt)))
      .returning({ id: tasks.id });
    await tx.update(tasks).set({ deletedAt }).where(eq(tasks.id, id));
    for (const taskId of [id, ...children.map((c) => c.id)]) {
      await recordChanges(
        {
          entity: "task",
          entityId: taskId,
          actorId,
          before: { deleted: false },
          after: { deleted: true },
          fields: ["deleted"],
        },
        tx
      );
    }
  });
}

/**
 * Undo `softDeleteTask` (#1041): the task and the subtasks deleted with it
 * (same `deleted_at`) come back. Only within `TASK_RESTORE_WINDOW_MS`, and
 * only for an admin or the person who deleted it (FORBIDDEN otherwise).
 * NOT_FOUND when the task doesn't exist or isn't deleted; INVALID once the
 * window has passed.
 */
export async function restoreTask(
  id: string,
  actor: { staffId: string; isAdmin: boolean },
  now: Date = new Date()
): Promise<void> {
  const [row] = await db
    .select({ deletedAt: tasks.deletedAt })
    .from(tasks)
    .where(eq(tasks.id, id))
    .limit(1);
  const deletedAt = row?.deletedAt ?? null;
  if (!deletedAt) throw flowError("NOT_FOUND", "task");
  if (now.getTime() - deletedAt.getTime() > TASK_RESTORE_WINDOW_MS) throw flowError("INVALID", "restore window");
  if (!actor.isAdmin) {
    const [event] = await db
      .select({ actorId: historyEvents.actorId })
      .from(historyEvents)
      .where(
        and(
          eq(historyEvents.entity, "task"),
          eq(historyEvents.entityId, id),
          eq(historyEvents.field, "deleted"),
          eq(historyEvents.afterValue, "true")
        )
      )
      .orderBy(desc(historyEvents.eventAt), desc(historyEvents.createdAt))
      .limit(1);
    if (event?.actorId !== actor.staffId) throw flowError("FORBIDDEN", "task restore");
  }
  await db.transaction(async (tx) => {
    const children = await tx
      .update(tasks)
      .set({ deletedAt: null })
      .where(and(eq(tasks.parentTaskId, id), eq(tasks.deletedAt, deletedAt)))
      .returning({ id: tasks.id });
    await tx.update(tasks).set({ deletedAt: null }).where(eq(tasks.id, id));
    for (const taskId of [id, ...children.map((c) => c.id)]) {
      await recordChanges(
        {
          entity: "task",
          entityId: taskId,
          actorId: actor.staffId || null,
          before: { deleted: true },
          after: { deleted: false },
          fields: ["deleted"],
        },
        tx
      );
    }
  });
}

/**
 * Merge `duplicateIds` into `keepId`: move their checklist/support rows to
 * the survivor, then soft-delete the duplicates (same mechanism as
 * `softDeleteTask`, per duplicate).
 *
 * Conflict resolution:
 * - task_support (PK task_id+staff_id): a duplicate's support row is
 *   dropped when the keep task already has that staff member as support;
 *   moved otherwise.
 * - task_checklist_items: free-standing rows with their own id — all move,
 *   no dedupe needed.
 * - history_events: never deleted — entity_id is repointed at keepId so the
 *   bitácora is preserved in full on the surviving task.
 * - child tasks (parent_task_id): a duplicate's children move under keepId.
 *   If keepId is itself a subtask they become top-level (one level only);
 *   keepId itself never becomes its own child.
 * - task_dependencies: both sides are repointed at keepId. Pairs that would
 *   point keepId at itself, or repeat a pair keepId already has, are dropped.
 */
export async function mergeTasks(
  keepId: string,
  duplicateIds: string[],
  actorId: string
): Promise<TaskDetail> {
  const ids = [...new Set(duplicateIds)].filter((id) => id !== keepId);
  if (ids.length === 0) throw new Error("TASK_MERGE_NO_DUPLICATES");

  const keep = await loadLiveTask(keepId);
  const dupRows = await db
    .select()
    .from(tasks)
    .where(and(inArray(tasks.id, ids), isNull(tasks.deletedAt)));
  if (dupRows.length !== ids.length) throw new Error("TASK_NOT_FOUND");
  // An admin task only merges with admin tasks (BE §8.6): mixing would leak or strand it.
  const keepIsAdmin = keep.kind === "admin";
  if (dupRows.some((r) => (r.kind === "admin") !== keepIsAdmin)) throw flowError("INVALID", "kind");

  await db.transaction(async (tx) => {
    // task_support: drop collisions with support the keep task already has.
    const keepSupport = await tx
      .select({ staffId: taskSupport.staffId })
      .from(taskSupport)
      .where(eq(taskSupport.taskId, keepId));
    const keepStaffIds = new Set(keepSupport.map((r) => r.staffId));
    const dupSupport = await tx
      .select({ taskId: taskSupport.taskId, staffId: taskSupport.staffId })
      .from(taskSupport)
      .where(inArray(taskSupport.taskId, ids));
    for (const row of dupSupport) {
      if (keepStaffIds.has(row.staffId)) {
        await tx
          .delete(taskSupport)
          .where(and(eq(taskSupport.taskId, row.taskId), eq(taskSupport.staffId, row.staffId)));
      } else {
        await tx
          .update(taskSupport)
          .set({ taskId: keepId })
          .where(and(eq(taskSupport.taskId, row.taskId), eq(taskSupport.staffId, row.staffId)));
        keepStaffIds.add(row.staffId);
      }
    }

    // task_checklist_items: free-standing, move all, no dedupe.
    await tx
      .update(taskChecklistItems)
      .set({ taskId: keepId })
      .where(inArray(taskChecklistItems.taskId, ids));

    // history_events: never deleted, only repointed to the survivor.
    await tx
      .update(historyEvents)
      .set({ entityId: keepId })
      .where(and(eq(historyEvents.entity, "task"), inArray(historyEvents.entityId, ids)));

    // Child tasks: move under the survivor, or top-level if the survivor is a subtask.
    const keepIsSubtask =
      keep.parentTaskId !== null &&
      !ids.includes(keep.parentTaskId) &&
      (
        await tx
          .select({ id: tasks.id })
          .from(tasks)
          .where(and(eq(tasks.id, keep.parentTaskId), isNull(tasks.deletedAt)))
          .limit(1)
      ).length > 0;
    await tx
      .update(tasks)
      .set({ parentTaskId: keepIsSubtask ? null : keepId })
      .where(and(inArray(tasks.parentTaskId, ids), sql`${tasks.id} <> ${keepId}`));
    // The survivor was a child of a merged duplicate: it's top-level now.
    if (keep.parentTaskId !== null && ids.includes(keep.parentTaskId)) {
      await tx.update(tasks).set({ parentTaskId: null }).where(eq(tasks.id, keepId));
    }

    // task_dependencies: repoint both sides, dropping self-pairs and repeats.
    const allIds = [keepId, ...ids];
    const deps = await tx
      .select({ id: taskDependencies.id, taskId: taskDependencies.taskId, dependsOnTaskId: taskDependencies.dependsOnTaskId })
      .from(taskDependencies)
      .where(or(inArray(taskDependencies.taskId, allIds), inArray(taskDependencies.dependsOnTaskId, allIds)));
    const remap = (id: string) => (ids.includes(id) ? keepId : id);
    const seen = new Set<string>();
    // Rows already on keepId claim their pair first so they're the ones kept.
    const ordered = [
      ...deps.filter((d) => !ids.includes(d.taskId) && !ids.includes(d.dependsOnTaskId)),
      ...deps.filter((d) => ids.includes(d.taskId) || ids.includes(d.dependsOnTaskId)),
    ];
    for (const d of ordered) {
      const taskId = remap(d.taskId);
      const dependsOnTaskId = remap(d.dependsOnTaskId);
      const key = `${taskId}:${dependsOnTaskId}`;
      if (taskId === dependsOnTaskId || seen.has(key)) {
        await tx.delete(taskDependencies).where(eq(taskDependencies.id, d.id));
        continue;
      }
      seen.add(key);
      if (taskId !== d.taskId || dependsOnTaskId !== d.dependsOnTaskId) {
        await tx.update(taskDependencies).set({ taskId, dependsOnTaskId }).where(eq(taskDependencies.id, d.id));
      }
    }

    // Soft-delete the duplicates, recording it like a normal delete.
    await tx.update(tasks).set({ deletedAt: new Date() }).where(inArray(tasks.id, ids));
    for (const dup of dupRows) {
      await recordChanges(
        {
          entity: "task",
          entityId: dup.id,
          actorId,
          before: { deleted: false },
          after: { deleted: true },
          fields: ["deleted"],
        },
        tx
      );
    }
    await recordComment(
      {
        entity: "task",
        entityId: keepId,
        actorId,
        comment: `Fusión: se combinaron ${dupRows.length} tarea(s) duplicada(s) (${dupRows
          .map((r) => r.title)
          .join(", ")}) en esta tarea.`,
      },
      tx
    );
  });

  return (await getTask(keepId))!;
}

export async function setTaskSupport(
  taskId: string,
  staffIds: string[],
  actorId: string,
  options: { silent?: boolean } = {}
): Promise<StaffRef[]> {
  const wanted = new Set(staffIds);
  const [task] = await db.select({ kind: tasks.kind }).from(tasks).where(eq(tasks.id, taskId)).limit(1);
  if (task?.kind === "admin") await requireAdminAssignees([...wanted]);
  const current = await db
    .select({ staffId: taskSupport.staffId })
    .from(taskSupport)
    .where(eq(taskSupport.taskId, taskId));
  const currentIds = new Set(current.map((c) => c.staffId));
  const toRemove = [...currentIds].filter((id) => !wanted.has(id));
  const toAdd = [...wanted].filter((id) => !currentIds.has(id));

  if (toRemove.length > 0) {
    await db.delete(taskSupport).where(and(eq(taskSupport.taskId, taskId), inArray(taskSupport.staffId, toRemove)));
  }
  if (toAdd.length > 0) {
    await db.insert(taskSupport).values(toAdd.map((staffId) => ({ taskId, staffId })));
  }
  if (!options.silent && (toAdd.length > 0 || toRemove.length > 0)) {
    // The bitácora reads names ("Ana López, Luis Pérez"), not ids (#1038).
    const ids = [...new Set([...currentIds, ...wanted])];
    const people = await db.select({ id: staff.id, name: staff.name }).from(staff).where(inArray(staff.id, ids));
    const nameOf = new Map(people.map((p) => [p.id, p.name]));
    const names = (set: Set<string>) =>
      [...set]
        .map((id) => nameOf.get(id) ?? id)
        .sort((x, y) => x.localeCompare(y, "es"))
        .join(", ");
    await recordChanges({
      entity: "task",
      entityId: taskId,
      actorId,
      before: { support: names(currentIds) },
      after: { support: names(wanted) },
      fields: ["support"],
    });
  }
  return (await loadSupport([taskId])).get(taskId) ?? [];
}

// ── Checklist ───────────────────────────────────────────────────────────────
/**
 * Persists a manual drag-and-drop order for a project's tasks (Actividades).
 * Rewrites sortOrder for every id given, scoped to that project so a stray
 * id from another project can't be repositioned by mistake. Not a tracked
 * field — reordering doesn't change any task content, just display order.
 */
export async function reorderProjectTasks(projectId: string, orderedTaskIds: string[]): Promise<void> {
  await db.transaction(async (tx) => {
    for (const [i, id] of orderedTaskIds.entries()) {
      await tx
        .update(tasks)
        .set({ sortOrder: i })
        .where(and(eq(tasks.id, id), eq(tasks.projectId, projectId), isNull(tasks.deletedAt)));
    }
  });
}

/**
 * Rewrites sortOrder for every id given, across projects — used by the
 * Actividades General view, where one área panel mixes several projects.
 * Relative order inside each project is preserved, so the per-department
 * project panels keep showing a consistent order too.
 */
export async function reorderTasks(orderedTaskIds: string[]): Promise<void> {
  await db.transaction(async (tx) => {
    for (const [i, id] of orderedTaskIds.entries()) {
      await tx.update(tasks).set({ sortOrder: i }).where(and(eq(tasks.id, id), isNull(tasks.deletedAt)));
    }
  });
}

// ── Comments and history ────────────────────────────────────────────────────
export async function addTaskComment(taskId: string, comment: string, actorId: string): Promise<HistoryEvent> {
  const text = comment.trim();
  if (!text) throw new Error("COMMENT_REQUIRED");
  await loadLiveTask(taskId);
  return recordComment({ entity: "task", entityId: taskId, actorId, comment: text });
}

export async function listTaskHistory(taskId: string): Promise<HistoryEvent[]> {
  return listHistory("task", taskId);
}

/** Tasks with any date inside the range, for the calendar. */
export async function listCalendar(dateFrom: string, dateTo: string, filters: TaskFilters, viewer: ViewerScope) {
  return listTasks({ ...filters, dateFrom, dateTo }, viewer);
}

export const newestFirst = desc(tasks.createdAt);

export interface TaskTrendSourceTask {
  id: string;
  createdAt: Date;
  project: { id: string; name: string; managerId: string | null };
  manager: { id: string } | null;
  support: StaffRef[];
}

/**
 * Dashboard "Avance de tareas" source (#601): live tasks created in the window
 * or completed in it, plus those completion events. Only moves into a status
 * that counts as completed are completions (BE §8.8; Cancelado isn't).
 * Archived, deleted and admin tasks (and tasks of deleted projects) are left out.
 */
export async function listTaskTrendSource(
  from: Date,
  to: Date
): Promise<{ tasks: TaskTrendSourceTask[]; completions: Array<{ taskId: string; at: Date }> }> {
  const statusEvents = await db
    .select({
      taskId: historyEvents.entityId,
      at: historyEvents.eventAt,
      field: historyEvents.field,
      before: historyEvents.beforeValue,
      after: historyEvents.afterValue,
    })
    .from(historyEvents)
    .where(
      and(
        eq(historyEvents.entity, "task"),
        eq(historyEvents.kind, "cambio"),
        inArray(historyEvents.field, ["status", "customStatusId"]),
        gte(historyEvents.eventAt, from),
        lt(historyEvents.eventAt, to)
      )
    );
  const statusIds = [
    ...new Set(
      statusEvents
        .filter((e) => e.field === "customStatusId")
        .flatMap((e) => [e.before, e.after])
        .filter((id): id is string => id !== null)
    ),
  ];
  // Deleted statuses included: the event happened while they existed.
  const statusRows =
    statusIds.length > 0
      ? await db
          .select({ id: taskStatuses.id, closes: taskStatuses.closes, countsAsCompleted: taskStatuses.countsAsCompleted })
          .from(taskStatuses)
          .where(inArray(sql`${taskStatuses.id}::text`, statusIds))
      : [];
  const events = completionsFromStatusEvents(
    statusEvents.map((e) => ({
      taskId: e.taskId,
      at: e.at,
      field: e.field as "status" | "customStatusId",
      before: e.before,
      after: e.after,
    })),
    new Map(statusRows.map((r) => [r.id, { closes: r.closes, countsAsCompleted: r.countsAsCompleted }]))
  );

  const completedIds = [...new Set(events.map((e) => e.taskId))];
  const createdInWindow = and(gte(tasks.createdAt, from), lt(tasks.createdAt, to));
  const rows = await db
    .select({
      id: tasks.id,
      createdAt: tasks.createdAt,
      managerId: tasks.managerId,
      projectId: projects.id,
      projectName: projects.name,
      projectManagerId: projects.managerId,
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(
      and(
        isNull(tasks.deletedAt),
        isNull(projects.deletedAt),
        eq(tasks.archived, false),
        // Admin tasks are left out of every dashboard widget (BE §8.8).
        ne(tasks.kind, "admin"),
        completedIds.length > 0 ? or(createdInWindow, inArray(tasks.id, completedIds)) : createdInWindow
      )
    );

  const support = await loadSupport(rows.map((r) => r.id));
  const liveIds = new Set(rows.map((r) => r.id));
  return {
    tasks: rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt,
      project: { id: r.projectId, name: r.projectName, managerId: r.projectManagerId },
      manager: r.managerId ? { id: r.managerId } : null,
      support: support.get(r.id) ?? [],
    })),
    completions: events.filter((e) => liveIds.has(e.taskId)),
  };
}

export type TaskDueDay = { date: string; due: number; etapaKey: string | null };

/**
 * Tareas Visual "Esta semana": the open tasks matching `filters` whose due
 * date (`coalesce(commitment_date, delivery_date)`) falls in `[from, to]`,
 * per day, with the etapa most of them are in (`mode()` over
 * `workflows.key`, null when none has an etapa). Open = not `completado` and
 * not in a live custom status that closes. Days with no task are left out.
 */
export async function taskDueByDay(
  filters: TaskFilters,
  viewer: ViewerScope,
  range: { from: string; to: string }
): Promise<TaskDueDay[]> {
  const due = sql`coalesce(${tasks.commitmentDate}, ${tasks.deliveryDate})`;
  const rows = await db
    .select({
      date: sql<string>`(${due})::text`,
      due: sql<number>`count(*)::int`,
      etapaKey: sql<string | null>`mode() within group (order by ${workflows.key})`,
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(workflows, eq(workflows.id, tasks.workflowId))
    .leftJoin(workflowPhases, eq(workflowPhases.id, tasks.phaseId))
    .leftJoin(projectSpaces, eq(projectSpaces.id, tasks.spaceId))
    .leftJoin(taskStatuses, and(eq(taskStatuses.id, tasks.customStatusId), isNull(taskStatuses.deletedAt)))
    .where(
      and(
        whereFilters(filters, viewer),
        ne(tasks.status, "completado"),
        sql`coalesce(${taskStatuses.closes}, false) = false`,
        sql`${due} between ${range.from}::date and ${range.to}::date`
      )
    )
    .groupBy(due)
    .orderBy(due);
  return rows.map((r) => ({ date: r.date, due: Number(r.due), etapaKey: r.etapaKey ?? null }));
}

export type TaskProjectCounts = { projectId: string; projectName: string; open: number; overdue: number; completed: number };

/**
 * Tareas Esencial card counts (`qk.tareas.byProject`), one `GROUP BY
 * project` over the tasks matching `filters` without `mostrar`: the open
 * ones, the open ones due before `today` (`coalesce(commitment_date,
 * delivery_date)`, America/Mexico_City by default) and the closed ones.
 * Open = not `completado` and not in a live custom status that closes.
 * Projects with no matching task are left out.
 */
export async function taskProjectCounts(
  filters: TaskFilters,
  viewer: ViewerScope,
  today: string = todayInAppTimeZone()
): Promise<TaskProjectCounts[]> {
  const base: TaskFilters = { ...filters, mostrar: undefined };
  const open = openTaskSql();
  const rows = await db
    .select({
      projectId: tasks.projectId,
      projectName: projects.name,
      open: sql<number>`(count(*) filter (where ${open}))::int`,
      overdue: sql<number>`(count(*) filter (where ${overdueTaskSql(today)}))::int`,
      completed: sql<number>`(count(*) filter (where not ${open}))::int`,
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(workflows, eq(workflows.id, tasks.workflowId))
    .leftJoin(workflowPhases, eq(workflowPhases.id, tasks.phaseId))
    .leftJoin(projectSpaces, eq(projectSpaces.id, tasks.spaceId))
    .where(whereFilters(base, viewer))
    .groupBy(tasks.projectId, projects.name);
  return rows.map((r) => ({
    projectId: r.projectId,
    projectName: r.projectName,
    open: Number(r.open),
    overdue: Number(r.overdue),
    completed: Number(r.completed),
  }));
}

// ── Tareas Analítico summary (#988) ─────────────────────────────────────────

/** The five counts of a summary row (`TareasSummaryCounts`) over the rows of its group. */
function summaryCountColumns(today: string) {
  const overdue = overdueTaskSql(today);
  return {
    total: sql<number>`count(*)::int`,
    open: sql<number>`(count(*) filter (where ${openTaskSql()}))::int`,
    overdue: sql<number>`(count(*) filter (where ${overdue}))::int`,
    blocked: sql<number>`(count(*) filter (where ${tasks.status} = 'bloqueado'))::int`,
    daysLateSum: sql<number>`(coalesce(sum(${todaySql(today)} - ${taskDueSql()}) filter (where ${overdue}), 0))::int`,
  };
}

function summaryCounts(r: { total: number; open: number; overdue: number; blocked: number; daysLateSum: number }): TareasSummaryCounts {
  return {
    total: Number(r.total),
    open: Number(r.open),
    overdue: Number(r.overdue),
    blocked: Number(r.blocked),
    daysLateSum: Number(r.daysLateSum),
  };
}

/**
 * Tareas Analítico counts (`qk.tareas.summary(f)`) in one statement:
 * `GROUP BY GROUPING SETS ((project, etapa), (project), ())`, with
 * `grouping()` telling the levels apart. Open = not completado and no
 * closing custom status; overdue = open and `coalesce(commitment_date,
 * delivery_date) < today` (`today` in America/Mexico_City, `YYYY-MM-DD`);
 * `daysLateSum` adds `today - due` over the overdue tasks. Same viewer scope
 * as the rows (`whereFilters`: admin tasks only for administrators who ask).
 *
 * `unfiltered` is the same filters without `mostrar` (one more grouped read,
 * only when `mostrar` is set). Projects by overdue desc, then name; etapas by
 * sort order with "Sin etapa" last.
 */
export async function taskSummary(filters: TaskFilters, viewer: ViewerScope, today: string): Promise<TareasSummary> {
  const f: TaskFilters = { ...filters, today };
  const counts = summaryCountColumns(today);
  const grouped = db
    .select({
      projectId: tasks.projectId,
      projectName: projects.name,
      workflowId: tasks.workflowId,
      workflowKey: workflows.key,
      workflowName: workflows.name,
      workflowSortOrder: workflows.sortOrder,
      projectLevel: sql<number>`grouping(${tasks.projectId})::int`,
      etapaLevel: sql<number>`grouping(${tasks.workflowId})::int`,
      ...counts,
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(workflows, eq(workflows.id, tasks.workflowId))
    // The search matches fase and espacio names too.
    .leftJoin(workflowPhases, eq(workflowPhases.id, tasks.phaseId))
    .leftJoin(projectSpaces, eq(projectSpaces.id, tasks.spaceId))
    .where(whereFilters(f, viewer))
    .groupBy(
      sql`grouping sets ((${tasks.projectId}, ${projects.name}, ${tasks.workflowId}, ${workflows.key}, ${workflows.name}, ${workflows.sortOrder}), (${tasks.projectId}, ${projects.name}), ())`
    );
  const unfilteredQuery = f.mostrar
    ? db
        .select({
          id: tasks.projectId,
          name: projects.name,
          workflowId: tasks.workflowId,
          total: sql<number>`count(*)::int`,
        })
        .from(tasks)
        .innerJoin(projects, eq(projects.id, tasks.projectId))
        .leftJoin(workflows, eq(workflows.id, tasks.workflowId))
        .leftJoin(workflowPhases, eq(workflowPhases.id, tasks.phaseId))
        .leftJoin(projectSpaces, eq(projectSpaces.id, tasks.spaceId))
        .where(whereFilters({ ...f, mostrar: undefined }, viewer))
        .groupBy(tasks.projectId, projects.name, tasks.workflowId)
    : Promise.resolve(null);
  const [rows, unfilteredRows] = await Promise.all([grouped, unfilteredQuery]);

  let totals: TareasSummary["totals"] = { ...EMPTY_SUMMARY_COUNTS, projects: 0 };
  const byProject = new Map<string, TareasSummaryProject>();
  const projectOf = (id: string, name: string): TareasSummaryProject => {
    let entry = byProject.get(id);
    if (!entry) {
      entry = { project: { id, name }, ...EMPTY_SUMMARY_COUNTS, etapas: [] };
      byProject.set(id, entry);
    }
    return entry;
  };
  for (const r of rows) {
    const c = summaryCounts(r);
    if (Number(r.projectLevel) === 1) {
      totals = { ...c, projects: 0 };
      continue;
    }
    const entry = projectOf(r.projectId, r.projectName);
    if (Number(r.etapaLevel) === 1) {
      Object.assign(entry, c);
      continue;
    }
    entry.etapas.push({
      etapa: r.workflowId
        ? { id: r.workflowId, key: r.workflowKey ?? null, name: r.workflowName ?? SIN_ETAPA_LABEL, sortOrder: r.workflowSortOrder ?? SIN_ETAPA_SORT }
        : { id: null, key: null, name: SIN_ETAPA_LABEL, sortOrder: SIN_ETAPA_SORT },
      ...c,
    });
  }
  const projectsOut = [...byProject.values()].filter((p) => p.total > 0);
  for (const p of projectsOut) p.etapas.sort(compareSummaryEtapas);
  projectsOut.sort(compareSummaryProjects);
  totals.projects = projectsOut.length;

  // Without `mostrar` the filtered set is the unfiltered one.
  const sourceRows =
    unfilteredRows ??
    projectsOut.flatMap((p) =>
      p.etapas.map((t) => ({ id: p.project.id, name: p.project.name, workflowId: t.etapa.id, total: t.total }))
    );
  const unfilteredById = new Map<string, TareasSummaryUnfilteredProject>();
  for (const r of sourceRows) {
    const entry = unfilteredById.get(r.id) ?? { id: r.id, name: r.name, total: 0, byEtapa: {} };
    const n = Number(r.total);
    entry.total += n;
    const key = summaryEtapaKey(r.workflowId);
    entry.byEtapa[key] = (entry.byEtapa[key] ?? 0) + n;
    unfilteredById.set(r.id, entry);
  }
  const projectList = [...unfilteredById.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
  return {
    projects: projectsOut,
    totals,
    unfiltered: {
      projects: projectList.length,
      total: projectList.reduce((sum, p) => sum + p.total, 0),
      projectList,
    },
  };
}

// ── Mi espacio counts (#1051) ───────────────────────────────────────────────

/** Days late by the commitment date only (Mi espacio's rule, `dueInfo`). */
function commitmentDaysLateSql(today: string): SQL {
  return sql`(${today}::date - ${tasks.commitmentDate})`;
}

/**
 * Mi espacio's task counts (`qk.me.tasksSummary(input)`) in one statement:
 * `GROUP BY GROUPING SETS ((project, etapa), (project), (etapa), ())` over
 * the tasks of `scope` (mine: Responsable or apoyo, live, not archived),
 * with `FILTER` columns for every open task (KPIs, Etapa chips, board
 * columns, Esencial cards) and for the ones `match` narrows to (etapa,
 * search, En retraso: the Analítico groups). Mi espacio's date rule: the
 * commitment date only; overdue = open and committed before `today`.
 * Closed tasks are counted per group for "Ocultar completadas" off.
 */
export async function myTaskSummary(
  scope: TaskFilters,
  match: TaskFilters,
  viewer: ViewerScope,
  dates: { today: string; sunday: string }
): Promise<MyTasksSummary> {
  const { today, sunday } = dates;
  const open = openTaskSql();
  const matches = rowFilters({ ...scope, ...match, today }, viewer);
  const overdue = sql`(${open} and ${tasks.commitmentDate} < ${today}::date)`;
  const shownOpen = sql`(${open} and ${matches})`;
  const shownOverdue = sql`(${overdue} and ${matches})`;
  const late = commitmentDaysLateSql(today);
  const rows = await db
    .select({
      projectId: tasks.projectId,
      projectName: projects.name,
      workflowId: tasks.workflowId,
      workflowKey: workflows.key,
      workflowName: workflows.name,
      workflowSortOrder: workflows.sortOrder,
      projectLevel: sql<number>`grouping(${tasks.projectId})::int`,
      etapaLevel: sql<number>`grouping(${tasks.workflowId})::int`,
      openAll: sql<number>`(count(*) filter (where ${open}))::int`,
      overdueAll: sql<number>`(count(*) filter (where ${overdue}))::int`,
      dueToday: sql<number>`(count(*) filter (where ${open} and ${tasks.commitmentDate} = ${today}::date))::int`,
      semana: sql<number>`(count(*) filter (where ${open} and ${tasks.commitmentDate} > ${today}::date and ${tasks.commitmentDate} <= ${sunday}::date))::int`,
      despues: sql<number>`(count(*) filter (where ${open} and (${tasks.commitmentDate} is null or ${tasks.commitmentDate} > ${sunday}::date)))::int`,
      nearestDue: sql<string | null>`(min(${tasks.commitmentDate}) filter (where ${open}))::text`,
      open: sql<number>`(count(*) filter (where ${shownOpen}))::int`,
      overdue: sql<number>`(count(*) filter (where ${shownOverdue}))::int`,
      blocked: sql<number>`(count(*) filter (where ${shownOpen} and ${tasks.status} = 'bloqueado'))::int`,
      daysLateSum: sql<number>`(coalesce(sum(${late}) filter (where ${shownOverdue}), 0))::int`,
      maxDaysLate: sql<number>`(coalesce(max(${late}) filter (where ${shownOverdue}), 0))::int`,
      closed: sql<number>`(count(*) filter (where not ${open} and ${matches}))::int`,
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(workflows, eq(workflows.id, tasks.workflowId))
    // The search matches fase and espacio names too.
    .leftJoin(workflowPhases, eq(workflowPhases.id, tasks.phaseId))
    .leftJoin(projectSpaces, eq(projectSpaces.id, tasks.spaceId))
    .where(rowFilters(scope, viewer))
    .groupBy(
      sql`grouping sets ((${tasks.projectId}, ${projects.name}, ${tasks.workflowId}, ${workflows.key}, ${workflows.name}, ${workflows.sortOrder}), (${tasks.projectId}, ${projects.name}), (${tasks.workflowId}, ${workflows.key}, ${workflows.name}, ${workflows.sortOrder}), ())`
    );

  const counts = (r: (typeof rows)[number]): MyTasksCounts => ({
    open: Number(r.open),
    overdue: Number(r.overdue),
    blocked: Number(r.blocked),
    daysLateSum: Number(r.daysLateSum),
    maxDaysLate: Number(r.maxDaysLate),
    closed: Number(r.closed),
  });
  const summary: MyTasksSummary = {
    today,
    all: { open: 0, overdue: 0, dueToday: 0, buckets: { hoy: 0, semana: 0, despues: 0 }, projects: 0 },
    etapas: [],
    shown: { ...EMPTY_MY_TASKS_COUNTS, projects: 0 },
    projects: [],
    esencial: [],
  };
  const byProject = new Map<string, MyTasksSummaryProject>();
  const projectOf = (id: string, name: string): MyTasksSummaryProject => {
    let entry = byProject.get(id);
    if (!entry) {
      entry = { project: { id, name }, ...EMPTY_MY_TASKS_COUNTS, etapas: [] };
      byProject.set(id, entry);
    }
    return entry;
  };
  for (const r of rows) {
    const projectLevel = Number(r.projectLevel) === 1;
    const etapaLevel = Number(r.etapaLevel) === 1;
    if (projectLevel && etapaLevel) {
      const openAll = Number(r.openAll);
      const overdueAll = Number(r.overdueAll);
      const dueToday = Number(r.dueToday);
      summary.all = {
        open: openAll,
        overdue: overdueAll,
        dueToday,
        buckets: { hoy: overdueAll + dueToday, semana: Number(r.semana), despues: Number(r.despues) },
        projects: 0,
      };
      summary.shown = { ...counts(r), projects: 0 };
    } else if (projectLevel) {
      // An etapa across projects: the Etapa chips count every open task of mine.
      if (r.workflowId && r.workflowKey && Number(r.openAll) > 0) {
        summary.etapas.push({
          id: r.workflowId,
          key: r.workflowKey,
          name: r.workflowName ?? "",
          sortOrder: r.workflowSortOrder ?? SIN_ETAPA_SORT,
          open: Number(r.openAll),
        });
      }
    } else if (etapaLevel) {
      const entry = projectOf(r.projectId, r.projectName);
      Object.assign(entry, counts(r));
      if (Number(r.openAll) > 0) {
        summary.esencial.push({
          project: { id: r.projectId, name: r.projectName },
          open: Number(r.openAll),
          overdue: Number(r.overdueAll),
          nearestDue: r.nearestDue ? r.nearestDue.slice(0, 10) : null,
        });
      }
    } else {
      const c = counts(r);
      if (c.open + c.closed === 0) continue;
      projectOf(r.projectId, r.projectName).etapas.push({
        etapa: r.workflowId
          ? { id: r.workflowId, key: r.workflowKey ?? null, name: r.workflowName ?? SIN_ETAPA_LABEL, sortOrder: r.workflowSortOrder ?? SIN_ETAPA_SORT }
          : { id: null, key: null, name: SIN_ETAPA_LABEL, sortOrder: SIN_ETAPA_SORT },
        ...c,
      });
    }
  }
  const byName = (a: string, b: string) => a.localeCompare(b, "es");
  summary.etapas.sort((a, b) => a.sortOrder - b.sortOrder || byName(a.name, b.name));
  summary.projects = [...byProject.values()].filter((p) => p.open + p.closed > 0);
  for (const p of summary.projects) {
    p.etapas.sort((a, b) => a.etapa.sortOrder - b.etapa.sortOrder || byName(a.etapa.name, b.etapa.name));
  }
  summary.projects.sort((a, b) => Number(b.overdue > 0) - Number(a.overdue > 0) || byName(a.project.name, b.project.name));
  summary.shown.projects = summary.projects.filter((p) => p.open > 0).length;
  summary.all.projects = summary.esencial.length;
  summary.esencial.sort((a, b) => {
    const late = Number(b.overdue > 0) - Number(a.overdue > 0);
    if (late !== 0) return late;
    if (a.nearestDue !== b.nearestDue) {
      if (a.nearestDue === null) return 1;
      if (b.nearestDue === null) return -1;
      return a.nearestDue < b.nearestDue ? -1 : 1;
    }
    return byName(a.project.name, b.project.name);
  });
  return summary;
}
