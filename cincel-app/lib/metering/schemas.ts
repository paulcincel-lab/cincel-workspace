/**
 * zod schemas of the metering contracts (#1187, #1190, #1191): the service's
 * answers (validated before they are stored) and the `app_settings` JSON.
 * Plain module, client-safe.
 */
import { z } from "zod";

import { OFFICIAL_CINCEL_ROLES } from "@/lib/data/roles";
import { USAGE_FEATURES } from "@/lib/metering/types";
import { versionedSetting } from "@/lib/validation/redesign";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const MeteringPeriodSchema = z.object({ from: isoDate, to: isoDate });

export const BillingSummarySchema = z.object({
  period: MeteringPeriodSchema,
  planName: z.string().nullable(),
  totalMxn: z.number(),
  lineItems: z.array(z.object({ label: z.string(), quantity: z.number().nullable(), amountMxn: z.number() })),
});

export const InvoicePageSchema = z.object({
  invoices: z.array(
    z.object({
      id: z.string(),
      issuedOn: isoDate,
      totalMxn: z.number(),
      status: z.enum(["pagada", "pendiente", "vencida"]),
      url: z.string().nullable(),
    }),
  ),
  nextCursor: z.string().nullable(),
});

export const UsageRowSchema = z.object({
  day: isoDate.nullable(),
  staffId: z.string().nullable(),
  feature: z.enum(USAGE_FEATURES).nullable(),
  model: z.string().nullable(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  costMxn: z.number().nonnegative(),
});

export const UsageGroupBySchema = z.enum(["staff", "feature", "model", "day"]);

export const UsageQuerySchema = MeteringPeriodSchema.extend({ groupBy: z.array(UsageGroupBySchema).max(4) });

// ── app_settings('usage_visibility') (#1190) ────────────────────────────────

export const USAGE_VISIBILITY_SETTING_KEY = "usage_visibility";

export const UsageVisibilityPolicySchema = z.object({
  mode: z.enum(["nadie", "todo_el_equipo", "por_rol", "por_persona"]),
  roles: z.array(z.enum(OFFICIAL_CINCEL_ROLES)),
  detail: z.enum(["tokens", "tokens_y_costo"]),
  showPersonalLimit: z.boolean(),
});

export const StoredUsageVisibilitySchema = versionedSetting(UsageVisibilityPolicySchema);

/** The default: nobody but administración sees usage. */
export const DEFAULT_USAGE_VISIBILITY: z.infer<typeof UsageVisibilityPolicySchema> = {
  mode: "nadie",
  roles: ["Administrador"],
  detail: "tokens",
  showPersonalLimit: false,
};

export const UsageVisibilityOverrideSchema = z.enum(["hereda", "siempre", "nunca"]);

// ── Limits (#1191) ──────────────────────────────────────────────────────────

export const DEFAULT_USAGE_ALERT_AT: readonly number[] = [80, 100];

export const UsageLimitInputSchema = z.object({
  staffId: z.string().uuid().nullable(),
  monthlyTokens: z.number().int().positive(),
  alertAt: z.array(z.number().int().min(1).max(200)).max(5).optional(),
  stopOnLimit: z.boolean().optional(),
});
