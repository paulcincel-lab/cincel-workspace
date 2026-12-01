/**
 * Ajustes › Consumo › Alertas (#1191): the page data and the action inputs.
 * Plain module, client-safe.
 */
import { z } from "zod";

import { UsageLimitInputSchema } from "@/lib/metering/schemas";
import type { UsageLimit, UsageVsLimit } from "@/lib/metering/types";

export type UsageLimitPerson = { id: string; name: string };

export type UsageLimitsPageData = {
  month: string;
  /** The workspace limit, or null when none is set. */
  workspace: UsageLimit | null;
  /** The per-person limits. */
  people: UsageLimit[];
  /** Every active person, for the "Agregar límite por persona" picker. */
  staff: UsageLimitPerson[];
  /** The month's usage against each limit, keyed by `staffId ?? "workspace"`. */
  usage: Record<string, UsageVsLimit>;
};

export const SaveUsageLimitInputSchema = UsageLimitInputSchema;

export const DeleteUsageLimitInputSchema = z.object({ staffId: z.string().uuid().nullable() });
