"use server";

import type { z } from "zod";

import { requireCapabilityUser } from "@/lib/auth/session";
import { loadMiConsumo, loadUsageVisibility } from "@/lib/loaders/consumo-visibilidad";
import type { MiConsumoData } from "@/lib/metering/mi-consumo";
import { EmptyInputSchema, type UsageVisibilityPageData } from "@/lib/metering/visibility-settings";
import { parseInput } from "@/lib/validation/redesign";

/**
 * Page data of #1190, one action per query key. Neither takes an id: Mi
 * consumo reads the session user's own rows (null when `canSeeOwnUsage`
 * says no), and the visibility policy is Administrador-only (FORBIDDEN).
 */

/** Ajustes › Consumo › Quién puede ver su propio consumo. */
export async function getUsageVisibilityPageData(input: z.input<typeof EmptyInputSchema> = {}): Promise<UsageVisibilityPageData> {
  parseInput(EmptyInputSchema, input);
  return loadUsageVisibility(await requireCapabilityUser());
}

/** Ajustes › Personal › Mi consumo: the signed-in person's own usage, or null when it is not allowed. */
export async function getMiConsumoPageData(input: z.input<typeof EmptyInputSchema> = {}): Promise<MiConsumoData | null> {
  parseInput(EmptyInputSchema, input);
  return loadMiConsumo(await requireCapabilityUser());
}
