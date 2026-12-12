/**
 * "Abrir tareas" (#1301): how `?tarea=<id>` opens a task. Pure and
 * client-safe; the actions are in `lib/actions/task-open-mode-actions.ts`.
 */
import type { TaskOpenMode } from "@/lib/types/redesign";

/** Without an org default, tasks open in the side panel, as they always did. */
export const DEFAULT_TASK_OPEN_MODE: TaskOpenMode = "panel";

export const TASK_OPEN_MODES: readonly TaskOpenMode[] = ["panel", "ventana"];

export const TASK_OPEN_MODE_LABELS: Record<TaskOpenMode, string> = {
  panel: "Panel lateral",
  ventana: "Ventana emergente",
};

/** What the viewer's "Abrir tareas" resolves to, and who may change the org default. */
export type TaskOpenModeState = {
  /** The mode in use: the viewer's own choice, else the org default. */
  mode: TaskOpenMode;
  /** The viewer's own choice; null follows the org default. */
  own: TaskOpenMode | null;
  orgDefault: TaskOpenMode;
  /** `canManageAppearance`: may use "Hacer predeterminado". */
  canMakeDefault: boolean;
};

/** The viewer's own choice, else the org default, else `panel`. */
export function resolveTaskOpenMode(own: TaskOpenMode | null | undefined, orgDefault: TaskOpenMode | null | undefined): TaskOpenMode {
  return own ?? orgDefault ?? DEFAULT_TASK_OPEN_MODE;
}
