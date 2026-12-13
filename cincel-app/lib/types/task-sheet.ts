/**
 * The task sheet's one page-data call (`getTaskSheetData`, Query Migration
 * 4b, #956). Client-safe: type-only.
 */
import type { CatalogAssignableStaffOption } from "@/lib/types/catalog";
import type { ProjectSpace, TaskDetail, TaskRef, TaskStatusOption, WorkflowPhaseRef, WorkflowRef } from "@/lib/types/core";

export type TaskSheetData = {
  task: TaskDetail;
  /** `catalog.taskStatuses`. */
  statuses: TaskStatusOption[];
  /** `catalog.workflows`: active etapas (the Etapa select of a task without one). */
  workflows: WorkflowRef[];
  /** `catalog.assignableStaff(task.workflowId)`: `{id,name,suggested}` only, never `Staff`. */
  assignable: CatalogAssignableStaffOption[];
  /** `catalog.projectSpaces(task.projectId)`; empty for an admin task (not seeded then). */
  spaces: ProjectSpace[];
  /** The active fases of the task's etapa, by `sortOrder` (the Fase select); empty without an etapa. */
  phases: WorkflowPhaseRef[];
  /** `tasks.subtasks(id)`: seeded so opening the sheet is one request (#1306). */
  subtasks?: TaskRef[];
  /** `tasks.dependencies(id)`: seeded so opening the sheet is one request (#1306). */
  dependencies?: { dependsOn: TaskRef[]; blocks: TaskRef[] };
};

/**
 * The lists the editable task cells need (`getTaskCellCatalogs`, #1306): one
 * request instead of one per etapa and project. Each part seeds its own key.
 */
export type TaskCellCatalogsData = {
  /** `catalog.taskStatuses`. */
  statuses: TaskStatusOption[];
  /** The active fases of each requested etapa, by `sortOrder` (`taskPhasesKey`). */
  phases: Record<string, WorkflowPhaseRef[]>;
  /** `catalog.projectSpaces(projectId)` per requested project; null when the viewer can't see it. */
  spaces: Record<string, ProjectSpace[] | null>;
};
