"use server";

import { toActionResult } from "@/lib/actions/action-result";
import { canManageAppearance } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import * as orgAppearanceRepository from "@/lib/repositories/org-appearance-repository";
import { findUserPreferences, upsertUserPreferences } from "@/lib/repositories/preferences-repository";
import { DEFAULT_TASK_OPEN_MODE, resolveTaskOpenMode, type TaskOpenModeState } from "@/lib/tareas/task-open-mode";
import type { TaskOpenMode } from "@/lib/types/redesign";
import type { ActionResult } from "@/lib/types/schedule";
import { getStoredOrgAppearance } from "@/lib/ui/preferences-server";
import { DEFAULT_ORG_APPEARANCE } from "@/lib/ui/themes";
import { parseInput, TaskOpenModeSchema } from "@/lib/validation/redesign";

/**
 * "Abrir tareas" (#1301): each person picks Panel lateral or Ventana
 * emergente (`user_preferences.task_open_mode`, null = the org default), and
 * whoever can manage the appearance sets the org default
 * (`taskOpenModeDefault` in `app_settings('appearance.theme')`). No cookie and
 * no revalidation: the client reads `qk.me.taskOpenMode()`.
 */

async function stateFor(
  staffId: string,
  canMakeDefault: boolean,
  orgDefault?: TaskOpenMode,
): Promise<TaskOpenModeState> {
  const [row, org] = await Promise.all([
    findUserPreferences(db, staffId),
    orgDefault ? Promise.resolve(null) : getStoredOrgAppearance(),
  ]);
  const resolvedDefault = orgDefault ?? org?.taskOpenModeDefault ?? DEFAULT_TASK_OPEN_MODE;
  const own = row?.taskOpenMode ?? null;
  return { mode: resolveTaskOpenMode(own, resolvedDefault), own, orgDefault: resolvedDefault, canMakeDefault };
}

/** The caller's "Abrir tareas". Auth: staff. */
export async function fetchMyTaskOpenModeAction(): Promise<TaskOpenModeState> {
  const user = await requireCapabilityUser();
  return stateFor(user.member.id, canManageAppearance(user));
}

/**
 * Saves the caller's own choice; null goes back to the org default.
 * Errors: `INVALID`, as `{ ok: false, error }`.
 */
export async function setMyTaskOpenModeAction(mode: TaskOpenMode | null): Promise<ActionResult<TaskOpenModeState>> {
  return toActionResult(async () => {
    const user = await requireCapabilityUser();
    const next = mode === null ? null : parseInput(TaskOpenModeSchema, mode);
    await upsertUserPreferences(db, user.member.id, { taskOpenMode: next });
    return stateFor(user.member.id, canManageAppearance(user));
  });
}

/**
 * "Hacer predeterminado": sets the org default for everyone without an own
 * choice. Auth: `canManageAppearance`. Errors: `FORBIDDEN`, `INVALID`.
 */
export async function setOrgTaskOpenModeDefaultAction(mode: TaskOpenMode): Promise<ActionResult<TaskOpenModeState>> {
  return toActionResult(async () => {
    const user = await requireCapabilityUser();
    if (!canManageAppearance(user)) throw new Error("FORBIDDEN: appearance edit");
    const next = parseInput(TaskOpenModeSchema, mode);
    await orgAppearanceRepository.writeOrgAppearance((current) => {
      const { v: _v, ...kept } = current ?? { ...DEFAULT_ORG_APPEARANCE, v: 0 };
      return { ...kept, taskOpenModeDefault: next };
    });
    return stateFor(user.member.id, true, next);
  });
}
