/**
 * Ajustes › Consumo › "Quién puede ver su propio consumo" (#1190): the page
 * data and the action inputs. Plain module, client-safe.
 */
import { z } from "zod";

import { UsageVisibilityOverrideSchema, UsageVisibilityPolicySchema } from "@/lib/metering/schemas";
import type { UsageVisibilityOverride, UsageVisibilityPolicy } from "@/lib/metering/types";

export type UsageVisibilityPerson = {
  id: string;
  name: string;
  /** Official access role, or null when the person has none. */
  access: string | null;
  override: UsageVisibilityOverride;
};

export type UsageVisibilityPageData = {
  policy: UsageVisibilityPolicy;
  people: UsageVisibilityPerson[];
};

/** Administrador is always on, whatever the form sends. */
export function normalizeUsageVisibilityPolicy(policy: UsageVisibilityPolicy): UsageVisibilityPolicy {
  const roles = policy.roles.includes("Administrador") ? policy.roles : ["Administrador", ...policy.roles];
  return { ...policy, roles: [...new Set(roles)] };
}

export const SaveUsageVisibilityPolicyInputSchema = UsageVisibilityPolicySchema;

export const SetUsageVisibilityOverrideInputSchema = z.object({
  staffId: z.string().uuid(),
  override: UsageVisibilityOverrideSchema,
});

export const EmptyInputSchema = z.object({}).strict();
