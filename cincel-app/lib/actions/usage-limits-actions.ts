"use server";

import { toActionResult } from "@/lib/actions/action-result";
import { isSettingsAdministrator } from "@/lib/auth/ajustes-segments";
import { requireCapabilityUser } from "@/lib/auth/session";
import { loadUsageLimits } from "@/lib/loaders/consumo-limites";
import { evaluateUsageLimits } from "@/lib/metering/limits-server";
import { DeleteUsageLimitInputSchema, SaveUsageLimitInputSchema, type UsageLimitsPageData } from "@/lib/metering/limits-settings";
import type { UsageLimit, UsageLimitInput } from "@/lib/metering/types";
import { recordChange } from "@/lib/repositories/history-repository";
import { deleteUsageLimit, listUsageLimits, upsertUsageLimit } from "@/lib/repositories/metering-repository";
import { staffExists } from "@/lib/repositories/staff-repository";
import type { ActionResult } from "@/lib/types/schedule";
import { parseInput } from "@/lib/validation/redesign";

/**
 * Ajustes › Consumo › Alertas (#1191). Administrators only, re-checked in
 * every action; each change is logged in the history (entity `staff`).
 */

const describe = (l: UsageLimit | null): string | null =>
  l ? JSON.stringify({ monthlyTokens: l.monthlyTokens, alertAt: l.alertAt, stopOnLimit: l.stopOnLimit }) : null;

export async function fetchUsageLimitsAction(): Promise<UsageLimitsPageData> {
  const user = await requireCapabilityUser();
  return loadUsageLimits(user);
}

/** Saves the workspace limit (`staffId = null`) or one person's. */
export async function saveUsageLimitAction(input: UsageLimitInput): Promise<ActionResult<{ ok: true }>> {
  return toActionResult(async () => {
    const user = await requireCapabilityUser();
    if (!isSettingsAdministrator(user)) throw new Error("FORBIDDEN: usage limits edit");
    const parsed = parseInput(SaveUsageLimitInputSchema, input);
    if (parsed.staffId && !(await staffExists(parsed.staffId))) throw new Error("NOT_FOUND: staff");
    const before = (await listUsageLimits()).find((l) => l.staffId === parsed.staffId) ?? null;
    const saved = await upsertUsageLimit(parsed);
    if (!saved.ok) throw new Error(saved.error);
    const after = (await listUsageLimits()).find((l) => l.staffId === parsed.staffId) ?? null;
    if (describe(before) !== describe(after)) {
      await recordChange({
        entity: "staff",
        entityId: parsed.staffId ?? user.member.id,
        actorId: user.member.id,
        field: parsed.staffId ? "consumo_limite_persona" : "consumo_limite",
        before: describe(before),
        after: describe(after),
      });
    }
    // A lower limit may already be crossed: alert now instead of at the next sync.
    try {
      await evaluateUsageLimits();
    } catch {
      // The limit is saved; the next sync or assistant turn evaluates it again.
    }
    return { ok: true as const };
  });
}

/** Removes the workspace limit (`staffId = null`) or one person's. */
export async function deleteUsageLimitAction(input: { staffId: string | null }): Promise<ActionResult<{ ok: true }>> {
  return toActionResult(async () => {
    const user = await requireCapabilityUser();
    if (!isSettingsAdministrator(user)) throw new Error("FORBIDDEN: usage limits edit");
    const parsed = parseInput(DeleteUsageLimitInputSchema, input);
    const before = (await listUsageLimits()).find((l) => l.staffId === parsed.staffId) ?? null;
    if (!before) return { ok: true as const };
    const deleted = await deleteUsageLimit(parsed.staffId);
    if (!deleted.ok) throw new Error(deleted.error);
    await recordChange({
      entity: "staff",
      entityId: parsed.staffId ?? user.member.id,
      actorId: user.member.id,
      field: parsed.staffId ? "consumo_limite_persona" : "consumo_limite",
      before: describe(before),
      after: null,
    });
    return { ok: true as const };
  });
}
