"use server";

import { toActionResult } from "@/lib/actions/action-result";
import { isSettingsAdministrator } from "@/lib/auth/ajustes-segments";
import { requireCapabilityUser } from "@/lib/auth/session";
import {
  normalizeUsageVisibilityPolicy,
  SaveUsageVisibilityPolicyInputSchema,
  SetUsageVisibilityOverrideInputSchema,
} from "@/lib/metering/visibility-settings";
import { getUsageVisibilityPolicy, writeUsageVisibilityPolicy } from "@/lib/metering/visibility-server";
import { recordChange } from "@/lib/repositories/history-repository";
import { getUsageVisibilityOverride, setUsageVisibilityOverride } from "@/lib/repositories/metering-repository";
import { staffExists } from "@/lib/repositories/staff-repository";
import type { UsageVisibilityOverride, UsageVisibilityPolicy } from "@/lib/metering/types";
import type { ActionResult } from "@/lib/types/schedule";
import { parseInput } from "@/lib/validation/redesign";

/**
 * Ajustes › Consumo › "Quién puede ver su propio consumo" (#1190). Both
 * actions are administrators-only, re-checked here, and log every change in
 * the history (entity `staff`).
 */

/** Saves `app_settings('usage_visibility')`. Administrador stays on. */
export async function saveUsageVisibilityPolicyAction(input: UsageVisibilityPolicy): Promise<ActionResult<UsageVisibilityPolicy>> {
  return toActionResult(async () => {
    const user = await requireCapabilityUser();
    if (!isSettingsAdministrator(user)) throw new Error("FORBIDDEN: usage visibility edit");
    const next = normalizeUsageVisibilityPolicy(parseInput(SaveUsageVisibilityPolicyInputSchema, input));
    const before = await getUsageVisibilityPolicy();
    await writeUsageVisibilityPolicy(next);
    if (JSON.stringify(before) !== JSON.stringify(next)) {
      await recordChange({
        entity: "staff",
        entityId: user.member.id,
        actorId: user.member.id,
        field: "consumo_visibilidad",
        before: JSON.stringify(before),
        after: JSON.stringify(next),
      });
    }
    return next;
  });
}

/** Sets one person's override: "hereda" removes it. */
export async function setUsageVisibilityOverrideAction(input: {
  staffId: string;
  override: UsageVisibilityOverride;
}): Promise<ActionResult<{ staffId: string; override: UsageVisibilityOverride }>> {
  return toActionResult(async () => {
    const user = await requireCapabilityUser();
    if (!isSettingsAdministrator(user)) throw new Error("FORBIDDEN: usage visibility edit");
    const parsed = parseInput(SetUsageVisibilityOverrideInputSchema, input);
    if (!(await staffExists(parsed.staffId))) throw new Error("NOT_FOUND: staff");
    const before = await getUsageVisibilityOverride(parsed.staffId);
    const result = await setUsageVisibilityOverride(parsed.staffId, parsed.override);
    if (!result.ok) throw new Error(result.error);
    if (before !== parsed.override) {
      await recordChange({
        entity: "staff",
        entityId: parsed.staffId,
        actorId: user.member.id,
        field: "consumo_visibilidad_persona",
        before,
        after: parsed.override,
      });
    }
    return parsed;
  });
}
