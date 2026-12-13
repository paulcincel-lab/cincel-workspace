"use client";

import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { useRef } from "react";

import { setTaskEstimatedHoursAction } from "@/lib/actions/calendario-actions";
import * as tasksActions from "@/lib/actions/tasks-actions";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import {
  patchTaskCommentCaches,
  refreshTareasAfterEdit,
  taskAssignInvalidations,
  taskPatchAffectsCounts,
  taskPhasesKey,
  taskStatusInvalidations,
  taskUpdateInvalidations,
  tareasListKeysHolding,
} from "@/lib/query/options/tareas";
import type { ParsedStatusValue } from "@/lib/tasks/status-options";
import type {
  CatalogAssignableStaffOption,
} from "@/lib/types/catalog";
import type {
  HistoryEvent,
  ProjectSpace,
  TaskAttachment,
  TaskDetail,
  TaskPatch,
  TaskStatusOption,
  WorkflowPhaseRef,
} from "@/lib/types/core";

/**
 * The task sheet's mutations (Query Migration 4b, #956), one hook per action,
 * each with the cache work of plan §3: the detail is written from the result
 * (`setQueryData`) or patched optimistically, and only the keys the edit can
 * change are invalidated. Actions are imported by module (`tasksActions.*`):
 * `setTaskStatusAction` also exists in other action files.
 */

type Detail = TaskDetail | null | undefined;
type Snapshot = { previous: Detail };

/** The task fields a mutation needs: its id and project. */
export type TaskSheetTarget = Pick<TaskDetail, "id" | "projectId">;

/** Options every sheet mutation takes: where its error copy goes (the sheet's alert). */
export type TaskSheetMutationOptions = { onError(text: string): void };

function detailKey(id: string) {
  return qk.tasks.detail(id);
}

/** Writes the detail an action returned. */
function setDetail(qc: QueryClient, task: TaskDetail): void {
  qc.setQueryData<TaskDetail | null>(detailKey(task.id), task);
}

/** Patches the cached detail (if any) after cancelling its in-flight fetch; returns the rollback snapshot. */
async function patchDetail(qc: QueryClient, id: string, patch: (task: TaskDetail) => TaskDetail): Promise<Snapshot> {
  await qc.cancelQueries({ queryKey: detailKey(id), exact: true });
  const previous = qc.getQueryData<TaskDetail | null>(detailKey(id));
  if (previous) qc.setQueryData<TaskDetail | null>(detailKey(id), patch(previous));
  return { previous };
}

function restoreDetail(qc: QueryClient, id: string, snap: Snapshot): void {
  if (snap.previous !== undefined) qc.setQueryData(detailKey(id), snap.previous);
}

/** Refetches the detail only (not its subtareas or dependencies, which share the key prefix). */
function refreshDetail(qc: QueryClient, id: string): Promise<void> {
  return qc.invalidateQueries({ queryKey: detailKey(id), exact: true });
}

/**
 * The cached detail with `patch` applied: the plain fields as they are, and
 * fase, espacio and responsable looked up in the catalogs the sheet already
 * seeded. An etapa change is left to the result (its fase and group follow
 * the server).
 */
function detailWithPatch(qc: QueryClient, task: TaskDetail, patch: TaskPatch): TaskDetail {
  if ("workflowId" in patch) return task;
  const next: TaskDetail = { ...task, ...(patch as Partial<TaskDetail>) };
  if ("phaseId" in patch) {
    const phases = qc.getQueryData<WorkflowPhaseRef[]>(taskPhasesKey(task.workflowId ?? ""));
    next.phase = patch.phaseId ? (phases?.find((p) => p.id === patch.phaseId) ?? task.phase) : null;
  }
  if ("spaceId" in patch) {
    const spaces = qc.getQueryData<ProjectSpace[]>(qk.catalog.projectSpaces(task.projectId));
    next.space = patch.spaceId ? (spaces?.find((sp) => sp.id === patch.spaceId) ?? task.space) : null;
  }
  if ("managerId" in patch) next.manager = managerOf(qc, task, patch.managerId ?? null);
  return next;
}

function managerOf(qc: QueryClient, task: TaskDetail, managerId: string | null): TaskDetail["manager"] {
  if (!managerId) return null;
  const staff = qc.getQueryData<CatalogAssignableStaffOption[]>(qk.catalog.assignableStaff(task.workflowId));
  const person = staff?.find((p) => p.id === managerId);
  return person ? { id: person.id, name: person.name } : task.manager;
}

/**
 * What an edit refreshes in the Tareas views: only the group(s) holding the
 * row and the summary refetch, the rest is marked stale; the facets refetch
 * only when a field that feeds the counts changed (#1314).
 */
function useTaskEditRefresh(task: TaskSheetTarget) {
  const holders = useRef<QueryKey[]>([]);
  return {
    /** Remember the groups that hold the row now, before an etapa move takes it out of one. */
    remember: (qc: QueryClient) => {
      holders.current = tareasListKeysHolding(qc, task.id);
    },
    refresh: (qc: QueryClient, countsChanged: boolean) => {
      refreshTareasAfterEdit(qc, { taskId: task.id, holders: holders.current, countsChanged });
      holders.current = [];
    },
  };
}

/** The keys an edit invalidates besides the Tareas views (those refresh through `refreshTareasAfterEdit`). */
function nonViewKeys(keys: QueryKey[]): QueryKey[] {
  return keys.filter((k) => k[0] !== qk.tareas.all[0]);
}

/**
 * `updateTaskAction`: the detail moves to the new values right away (rolled
 * back on error) and is then replaced by the result; the Tareas views refresh
 * as little as `refreshTareasAfterEdit` allows.
 */
export function useUpdateTaskMutation(task: TaskSheetTarget, options: TaskSheetMutationOptions) {
  const edit = useTaskEditRefresh(task);
  return useActionMutation<TaskPatch, TaskDetail, Snapshot>((patch) => tasksActions.updateTaskAction(task.id, patch), {
    optimistic: {
      onMutate: (qc, patch) => {
        if ("workflowId" in patch) edit.remember(qc);
        return patchDetail(qc, task.id, (current) => detailWithPatch(qc, current, patch));
      },
      rollback: (qc, snap) => restoreDetail(qc, task.id, snap),
    },
    setData: (qc, result) => setDetail(qc, result),
    invalidate: () => nonViewKeys(taskUpdateInvalidations()),
    refresh: (qc, patch) => edit.refresh(qc, taskPatchAffectsCounts(patch)),
    onFormError: options.onError,
  });
}

/**
 * `setTaskStatusAction` / `setTaskCustomStatusAction`: the detail moves to the
 * new status right away (rolled back on error), then the result replaces it.
 */
export function useTaskStatusMutation(
  task: TaskSheetTarget,
  statuses: readonly TaskStatusOption[],
  options: TaskSheetMutationOptions,
) {
  const edit = useTaskEditRefresh(task);
  return useActionMutation<ParsedStatusValue, TaskDetail, Snapshot>(
    (value) =>
      value.kind === "custom"
        ? tasksActions.setTaskCustomStatusAction(task.id, value.id)
        : tasksActions.setTaskStatusAction(task.id, value.status),
    {
      optimistic: {
        onMutate: (qc, value) =>
          patchDetail(qc, task.id, (current) => {
            if (value.kind === "base") return { ...current, status: value.status, customStatus: null };
            const custom = statuses.find((s) => s.id === value.id);
            if (!custom) return current;
            return {
              ...current,
              status: custom.closes ? "completado" : "en_proceso",
              customStatus: {
                id: custom.id,
                name: custom.name,
                closes: custom.closes,
                countsAsCompleted: custom.countsAsCompleted,
              },
            };
          }),
        rollback: (qc, snap) => restoreDetail(qc, task.id, snap),
      },
      setData: (qc, result) => setDetail(qc, result),
      invalidate: () => nonViewKeys(taskStatusInvalidations(task.projectId)),
      refresh: (qc) => edit.refresh(qc, true),
      onFormError: options.onError,
    },
  );
}

/** `assignTaskAction`: the responsable shows at once (rolled back on error); the views refresh as for any edit. */
export function useAssignTaskMutation(task: TaskSheetTarget, options: TaskSheetMutationOptions) {
  const edit = useTaskEditRefresh(task);
  return useActionMutation<string | null, TaskDetail, Snapshot>((managerId) => tasksActions.assignTaskAction(task.id, managerId), {
    optimistic: {
      onMutate: (qc, managerId) =>
        patchDetail(qc, task.id, (current) => ({ ...current, managerId, manager: managerOf(qc, current, managerId) })),
      rollback: (qc, snap) => restoreDetail(qc, task.id, snap),
    },
    setData: (qc, result) => setDetail(qc, result),
    invalidate: () => nonViewKeys(taskAssignInvalidations()),
    refresh: (qc) => edit.refresh(qc, true),
    onFormError: options.onError,
  });
}

/**
 * `addTaskCommentAction`: the new event is added to the detail's history, and
 * to the Comentarios cell of the loaded rows, from the result (no refetch).
 */
export function useAddTaskCommentMutation(task: TaskSheetTarget, options: TaskSheetMutationOptions) {
  return useActionMutation<string, HistoryEvent>((comment) => tasksActions.addTaskCommentAction(task.id, comment), {
    setData: (qc, event) => {
      qc.setQueryData<TaskDetail | null>(detailKey(task.id), (current) =>
        current ? { ...current, history: [event, ...current.history.filter((e) => e.id !== event.id)] } : current,
      );
      patchTaskCommentCaches(qc, event);
    },
    onFormError: options.onError,
  });
}

export type AttachmentVars = { file: File };

/**
 * `addTaskAttachmentAction`: the attachment is added from the result, then
 * the detail is refetched for the comment the upload records in its history.
 */
export function useAddTaskAttachmentMutation(task: TaskSheetTarget, options: TaskSheetMutationOptions) {
  return useActionMutation<AttachmentVars, TaskAttachment>(
    ({ file }) => {
      const formData = new FormData();
      formData.append("file", file);
      return tasksActions.addTaskAttachmentAction(task.id, formData);
    },
    {
      setData: (qc, attachment) => {
        qc.setQueryData<TaskDetail | null>(detailKey(task.id), (current) =>
          current
            ? { ...current, attachments: [...current.attachments.filter((a) => a.id !== attachment.id), attachment] }
            : current,
        );
        void refreshDetail(qc, task.id);
      },
      onFormError: options.onError,
    },
  );
}

/**
 * `setTaskEstimatedHoursAction` (#1084): the detail from the result; every
 * Tareas view, the project's Tareas tab and Inicio, and the calendar, whose
 * day meters count the hours.
 */
export function useEstimatedHoursMutation(task: TaskSheetTarget, options: TaskSheetMutationOptions) {
  const edit = useTaskEditRefresh(task);
  return useActionMutation<number | null, TaskDetail>((hours) => setTaskEstimatedHoursAction(task.id, hours), {
    setData: (qc, result) => setDetail(qc, result),
    invalidate: () => [...nonViewKeys(taskUpdateInvalidations()), qk.calendario.all],
    refresh: (qc) => edit.refresh(qc, false),
    onFormError: options.onError,
  });
}
