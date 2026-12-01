import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { canViewUsage } from "@/lib/auth/permissions";
import { DEFAULT_USAGE_VISIBILITY, StoredUsageVisibilitySchema, USAGE_VISIBILITY_SETTING_KEY } from "@/lib/metering/schemas";
import type { UsageVisibilityOverride, UsageVisibilityPolicy } from "@/lib/metering/types";
import {
  buildConsumoReport,
  lastOfMonth,
  type ConsumoFilters,
  type ConsumoPersonDetail,
  type ConsumoReport,
} from "@/lib/metering/usage-report";
import { getAppSetting } from "@/lib/repositories/app-settings-repository";
import { listUsageLimits, listUsageVisibilityOverrides } from "@/lib/repositories/metering-repository";
import { aggregateUsageDaily, listStaffLabels, listUsageOptions } from "@/lib/repositories/usage-report-repository";

/**
 * Ajustes › Consumo (#1189). Every loader re-checks `canViewUsage` (the page
 * guard and the Server Actions share it); FORBIDDEN otherwise. Reads come from
 * `usage_daily` through SQL aggregation: day, person and function with the
 * filters, the month of the limit without them.
 */

function assertCanViewUsage(user: AuthenticatedUser): void {
  if (!canViewUsage(user)) throw new Error("FORBIDDEN: usage");
}

async function readVisibilityPolicy(): Promise<UsageVisibilityPolicy> {
  const raw = await getAppSetting(USAGE_VISIBILITY_SETTING_KEY);
  if (raw === null) return DEFAULT_USAGE_VISIBILITY;
  try {
    const parsed = StoredUsageVisibilitySchema.safeParse(JSON.parse(raw));
    return parsed.success ? (parsed.data.data as UsageVisibilityPolicy) : DEFAULT_USAGE_VISIBILITY;
  } catch {
    return DEFAULT_USAGE_VISIBILITY;
  }
}

export async function loadConsumoReport(user: AuthenticatedUser, filters: ConsumoFilters): Promise<ConsumoReport> {
  assertCanViewUsage(user);
  const month = filters.to.slice(0, 7);
  const monthRange = { from: `${month}-01`, to: lastOfMonth(`${month}-01`) };
  const applied = { from: filters.from, to: filters.to, staffId: filters.staffId, feature: filters.feature, model: filters.model };

  const [dayRows, featureRows, staffRows, monthStaffRows, options, limits, policy, overrideRows] = await Promise.all([
    aggregateUsageDaily({ ...applied, groupBy: ["day"] }),
    aggregateUsageDaily({ ...applied, groupBy: ["feature"] }),
    aggregateUsageDaily({ ...applied, groupBy: ["staff"] }),
    aggregateUsageDaily({ ...monthRange, groupBy: ["staff"] }),
    listUsageOptions({ from: filters.from, to: filters.to }),
    listUsageLimits(),
    readVisibilityPolicy(),
    listUsageVisibilityOverrides(),
  ]);

  const ids = new Set<string>(options.staffIds);
  for (const row of [...staffRows, ...monthStaffRows]) if (row.staffId) ids.add(row.staffId);
  for (const limit of limits) if (limit.staffId) ids.add(limit.staffId);
  const staff = await listStaffLabels([...ids]);

  const overrides = new Map<string, UsageVisibilityOverride>(overrideRows.map((o) => [o.staffId, o.override]));
  return buildConsumoReport({
    filters,
    dayRows,
    featureRows,
    staffRows,
    monthStaffRows,
    staff,
    optionStaffIds: options.staffIds,
    optionModels: options.models,
    limits,
    policy,
    overrides,
    month,
  });
}

/** One person's daily breakdown for the period, with the function and model filters of the page. */
export async function loadConsumoPersona(
  user: AuthenticatedUser,
  input: { staffId: string; filters: ConsumoFilters },
): Promise<ConsumoPersonDetail> {
  assertCanViewUsage(user);
  const { filters } = input;
  const [rows, [label]] = await Promise.all([
    aggregateUsageDaily({
      from: filters.from,
      to: filters.to,
      staffId: input.staffId,
      feature: filters.feature,
      model: filters.model,
      groupBy: ["day"],
    }),
    listStaffLabels([input.staffId]),
  ]);
  return {
    staffId: input.staffId,
    name: label?.name ?? "Persona eliminada",
    rows: rows
      .filter((r): r is typeof r & { day: string } => r.day !== null)
      .map((r) => ({ day: r.day, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costMxn: r.costMxn })),
  };
}
