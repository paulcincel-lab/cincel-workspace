/**
 * Repository of the Consumo tables (#1187, #1190, #1191): `billing_snapshots`,
 * `usage_daily`, `staff_usage_visibility` and `usage_limits`. Authorization is
 * checked by the callers (`requireAdmin`, or `canSeeOwnUsage`).
 *
 * Stubs (#1187, #1190 and #1191 own the bodies): reads return safe empty
 * defaults, writes return `{ ok: false, error: "NOT_IMPLEMENTED" }`.
 */
import { notImplementedResult, stubDefault, type NotImplementedResult } from "@/lib/stubs";
import type {
  BillingSnapshot,
  MeteringPeriod,
  UsageDailyInput,
  UsageFeature,
  UsageLimit,
  UsageLimitInput,
  UsageVisibilityOverride,
} from "@/lib/metering/types";

/** The newest snapshot of a period, or null. */
export async function getLatestBillingSnapshot(period: MeteringPeriod): Promise<BillingSnapshot | null> {
  return stubDefault(null, period);
}

/** Stores or replaces the snapshot of a period (unique on the period). */
export async function upsertBillingSnapshot(
  input: Pick<BillingSnapshot, "payload" | "status"> & { period: MeteringPeriod },
): Promise<NotImplementedResult> {
  return notImplementedResult(input);
}

/** Idempotent import of usage rows: unique on `(day, staff_id, feature, model)`. */
export async function upsertUsageDaily(rows: UsageDailyInput[]): Promise<NotImplementedResult> {
  return notImplementedResult(rows);
}

export type UsageDailyRow = UsageDailyInput & { id: string };

/** Usage rows of a period; `staffId` limits them to one person (Mi consumo reads only the session's own). */
export async function listUsageDaily(input: {
  from: string;
  to: string;
  staffId?: string;
  feature?: UsageFeature;
}): Promise<UsageDailyRow[]> {
  return stubDefault([], input);
}

/** The per-person overrides of the visibility policy; people without a row inherit from their role. */
export async function listUsageVisibilityOverrides(): Promise<Array<{ staffId: string; override: Exclude<UsageVisibilityOverride, "hereda"> }>> {
  return stubDefault([]);
}

export async function getUsageVisibilityOverride(staffId: string): Promise<UsageVisibilityOverride> {
  return stubDefault("hereda" as UsageVisibilityOverride, staffId);
}

/** "hereda" removes the row. */
export async function setUsageVisibilityOverride(staffId: string, override: UsageVisibilityOverride): Promise<NotImplementedResult> {
  return notImplementedResult(staffId, override);
}

/** Every limit: the workspace's (`staffId = null`) and the per-person ones. */
export async function listUsageLimits(): Promise<UsageLimit[]> {
  return stubDefault([]);
}

export async function upsertUsageLimit(input: UsageLimitInput): Promise<NotImplementedResult> {
  return notImplementedResult(input);
}

export async function deleteUsageLimit(staffId: string | null): Promise<NotImplementedResult> {
  return notImplementedResult(staffId);
}
