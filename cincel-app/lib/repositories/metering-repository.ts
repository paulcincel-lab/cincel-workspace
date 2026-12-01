/**
 * Repository of the Consumo tables (#1187, #1190, #1191): `billing_snapshots`,
 * `usage_daily`, `staff_usage_visibility` and `usage_limits`. Authorization is
 * checked by the callers (`requireAdmin`, or `canSeeOwnUsage`).
 *
 * Billing snapshots and `usage_daily` are implemented (#1187). The visibility
 * overrides (#1190) and the limits (#1191) are implemented too.
 */
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { staffAccessRole } from "@/lib/auth/access-role";
import {
  assistantMessages,
  assistantThreads,
  billingSnapshots,
  notifications,
  staff,
  staffUsageVisibility,
  usageDaily,
  usageLimits,
} from "@/lib/db/schema";
import { DEFAULT_USAGE_ALERT_AT } from "@/lib/metering/schemas";
import type {
  BillingSnapshot,
  MeteringPeriod,
  UsageDailyInput,
  UsageDailyRow,
  UsageFeature,
  UsageLimit,
  UsageLimitInput,
  UsageVisibilityOverride,
} from "@/lib/metering/types";
import { usageLimitDedupeKey } from "@/lib/metering/types";

/** Result of a repository write that can't fail validation. */
export type MeteringWriteResult = { ok: true } | { ok: false; error: string };

const toIso = (d: Date) => d.toISOString();

/** The newest snapshot of a period, or null. */
export async function getLatestBillingSnapshot(period: MeteringPeriod): Promise<BillingSnapshot | null> {
  const [row] = await db
    .select()
    .from(billingSnapshots)
    .where(and(eq(billingSnapshots.periodStart, period.from), eq(billingSnapshots.periodEnd, period.to)))
    .orderBy(desc(billingSnapshots.fetchedAt))
    .limit(1);
  if (!row) return null;
  return {
    id: row.id,
    period: { from: row.periodStart, to: row.periodEnd },
    payload: row.payload,
    fetchedAt: toIso(row.fetchedAt),
    status: row.status,
  };
}

/** Stores or replaces the snapshot of a period (unique on the period). */
export async function upsertBillingSnapshot(
  input: Pick<BillingSnapshot, "payload" | "status"> & { period: MeteringPeriod },
): Promise<MeteringWriteResult> {
  const now = new Date();
  await db
    .insert(billingSnapshots)
    .values({
      periodStart: input.period.from,
      periodEnd: input.period.to,
      payload: input.payload,
      status: input.status,
      fetchedAt: now,
    })
    .onConflictDoUpdate({
      target: [billingSnapshots.periodStart, billingSnapshots.periodEnd],
      set: { payload: input.payload, status: input.status, fetchedAt: now, updatedAt: now },
    });
  return { ok: true };
}

const USAGE_UPSERT_CHUNK = 500;

/** Idempotent import of usage rows: unique on `(day, staff_id, feature, model)`. */
export async function upsertUsageDaily(rows: UsageDailyInput[]): Promise<MeteringWriteResult> {
  if (rows.length === 0) return { ok: true };
  // The same key twice in one statement would fail the upsert: keep the last one.
  const byKey = new Map<string, UsageDailyInput>();
  for (const r of rows) byKey.set(`${r.day}|${r.staffId}|${r.feature}|${r.model}`, r);
  const unique = [...byKey.values()];
  for (let i = 0; i < unique.length; i += USAGE_UPSERT_CHUNK) {
    await db
      .insert(usageDaily)
      .values(unique.slice(i, i + USAGE_UPSERT_CHUNK))
      .onConflictDoUpdate({
        target: [usageDaily.day, usageDaily.staffId, usageDaily.feature, usageDaily.model],
        set: {
          inputTokens: sql`excluded.input_tokens`,
          outputTokens: sql`excluded.output_tokens`,
          costMxn: sql`excluded.cost_mxn`,
          updatedAt: new Date(),
        },
      });
  }
  return { ok: true };
}


/** Usage rows of a period; `staffId` limits them to one person (Mi consumo reads only the session's own). */
export async function listUsageDaily(input: {
  from: string;
  to: string;
  staffId?: string;
  feature?: UsageFeature;
}): Promise<UsageDailyRow[]> {
  const rows = await db
    .select()
    .from(usageDaily)
    .where(
      and(
        gte(usageDaily.day, input.from),
        lte(usageDaily.day, input.to),
        input.staffId ? eq(usageDaily.staffId, input.staffId) : undefined,
        input.feature ? eq(usageDaily.feature, input.feature) : undefined,
      ),
    )
    .orderBy(asc(usageDaily.day));
  return rows.map((r) => ({
    id: r.id,
    day: r.day,
    staffId: r.staffId,
    feature: r.feature as UsageFeature,
    model: r.model,
    inputTokens: r.inputTokens,
    outputTokens: r.outputTokens,
    costMxn: r.costMxn,
  }));
}

/** Most recent import time of `usage_daily` in a period (when the cache was last refreshed), or null. */
export async function latestUsageDailyUpdate(input: { from: string; to: string; staffId?: string }): Promise<string | null> {
  const [row] = await db
    .select({ at: sql<Date | null>`max(${usageDaily.updatedAt})` })
    .from(usageDaily)
    .where(
      and(
        gte(usageDaily.day, input.from),
        lte(usageDaily.day, input.to),
        input.staffId ? eq(usageDaily.staffId, input.staffId) : undefined,
      ),
    );
  return row?.at ? new Date(row.at).toISOString() : null;
}

/** Active staff by lower-cased email: the stable key the service uses, mapped to `staff.id`. */
export async function listStaffIdsByEmail(): Promise<Map<string, string>> {
  const rows = await db
    .select({ id: staff.id, email: staff.email })
    .from(staff)
    .where(and(isNull(staff.deletedAt), isNotNull(staff.email)));
  const map = new Map<string, string>();
  for (const r of rows) if (r.email) map.set(r.email.trim().toLowerCase(), r.id);
  return map;
}

/** Assistant tokens per day from the local `assistant_messages.metadata.usage`, for the reconciliation. */
export async function sumAssistantTokensByDay(input: {
  from: string;
  to: string;
  timeZone: string;
}): Promise<Array<{ day: string; tokens: number }>> {
  const dayExpr = sql<string>`to_char((${assistantMessages.createdAt} at time zone ${input.timeZone})::date, 'YYYY-MM-DD')`;
  const rows = await db
    .select({
      day: dayExpr,
      tokens: sql<string>`coalesce(sum(coalesce((${assistantMessages.metadata}->'usage'->>'inputTokens')::bigint, 0) + coalesce((${assistantMessages.metadata}->'usage'->>'outputTokens')::bigint, 0)), 0)`,
    })
    .from(assistantMessages)
    .where(
      and(
        sql`(${assistantMessages.createdAt} at time zone ${input.timeZone})::date >= ${input.from}::date`,
        sql`(${assistantMessages.createdAt} at time zone ${input.timeZone})::date <= ${input.to}::date`,
      ),
    )
    .groupBy(dayExpr);
  return rows.map((r) => ({ day: r.day, tokens: Number(r.tokens) }));
}

/** Assistant conversations of one person with activity in the period (Mi consumo). */
export async function countAssistantThreadsInPeriod(input: { staffId: string; from: string; to: string }): Promise<number> {
  const [row] = await db
    .select({ n: sql<string>`count(*)` })
    .from(assistantThreads)
    .where(
      and(
        eq(assistantThreads.staffId, input.staffId),
        isNull(assistantThreads.deletedAt),
        sql`${assistantThreads.updatedAt}::date >= ${input.from}::date`,
        sql`${assistantThreads.updatedAt}::date <= ${input.to}::date`,
      ),
    );
  return Number(row?.n ?? 0);
}

/** The per-person overrides of the visibility policy; people without a row inherit from their role. */
export async function listUsageVisibilityOverrides(): Promise<Array<{ staffId: string; override: Exclude<UsageVisibilityOverride, "hereda"> }>> {
  const rows = await db.select({ staffId: staffUsageVisibility.staffId, override: staffUsageVisibility.override }).from(staffUsageVisibility);
  return rows.map((r) => ({ staffId: r.staffId, override: r.override as Exclude<UsageVisibilityOverride, "hereda"> }));
}

export async function getUsageVisibilityOverride(staffId: string): Promise<UsageVisibilityOverride> {
  const [row] = await db
    .select({ override: staffUsageVisibility.override })
    .from(staffUsageVisibility)
    .where(eq(staffUsageVisibility.staffId, staffId))
    .limit(1);
  return (row?.override as UsageVisibilityOverride | undefined) ?? "hereda";
}

/** "hereda" removes the row. */
export async function setUsageVisibilityOverride(staffId: string, override: UsageVisibilityOverride): Promise<MeteringWriteResult> {
  if (override === "hereda") {
    await db.delete(staffUsageVisibility).where(eq(staffUsageVisibility.staffId, staffId));
    return { ok: true };
  }
  await db
    .insert(staffUsageVisibility)
    .values({ staffId, override })
    .onConflictDoUpdate({ target: staffUsageVisibility.staffId, set: { override, updatedAt: new Date() } });
  return { ok: true };
}

/** Every limit: the workspace's (`staffId = null`) and the per-person ones. */
export async function listUsageLimits(): Promise<UsageLimit[]> {
  const rows = await db.select().from(usageLimits).orderBy(asc(usageLimits.createdAt));
  return rows.map((r) => ({
    id: r.id,
    staffId: r.staffId,
    monthlyTokens: r.monthlyTokens,
    alertAt: [...r.alertAt].sort((x, y) => x - y),
    stopOnLimit: r.stopOnLimit,
  }));
}

/** One row per scope: the workspace's or a person's. */
export async function upsertUsageLimit(input: UsageLimitInput): Promise<MeteringWriteResult> {
  const alertAt = [...new Set(input.alertAt ?? DEFAULT_USAGE_ALERT_AT)].sort((x, y) => x - y);
  const stopOnLimit = input.stopOnLimit ?? false;
  const [existing] = await db
    .select({ id: usageLimits.id })
    .from(usageLimits)
    .where(input.staffId ? eq(usageLimits.staffId, input.staffId) : isNull(usageLimits.staffId))
    .limit(1);
  if (existing) {
    await db
      .update(usageLimits)
      .set({ monthlyTokens: input.monthlyTokens, alertAt, stopOnLimit, updatedAt: new Date() })
      .where(eq(usageLimits.id, existing.id));
  } else {
    await db.insert(usageLimits).values({ staffId: input.staffId, monthlyTokens: input.monthlyTokens, alertAt, stopOnLimit });
  }
  return { ok: true };
}

export async function deleteUsageLimit(staffId: string | null): Promise<MeteringWriteResult> {
  await db.delete(usageLimits).where(staffId ? eq(usageLimits.staffId, staffId) : isNull(usageLimits.staffId));
  return { ok: true };
}

/** Synced tokens (input + output) of a month per person, from `usage_daily`, optionally of one feature. */
export async function sumUsageDailyTokensByStaff(input: {
  from: string;
  to: string;
  feature?: UsageFeature;
}): Promise<Map<string, number>> {
  const rows = await db
    .select({
      staffId: usageDaily.staffId,
      tokens: sql<string>`coalesce(sum(${usageDaily.inputTokens} + ${usageDaily.outputTokens}), 0)`,
    })
    .from(usageDaily)
    .where(
      and(
        gte(usageDaily.day, input.from),
        lte(usageDaily.day, input.to),
        input.feature ? eq(usageDaily.feature, input.feature) : undefined,
      ),
    )
    .groupBy(usageDaily.staffId);
  return new Map(rows.map((r) => [r.staffId, Number(r.tokens)]));
}

/** Assistant tokens of a month per person from the local `assistant_messages.metadata.usage` (between `from` inclusive and `to` exclusive instants). */
export async function sumLocalAssistantTokensByStaff(input: { from: Date; to: Date }): Promise<Map<string, number>> {
  const rows = await db
    .select({
      staffId: assistantThreads.staffId,
      tokens: sql<string>`coalesce(sum(coalesce((${assistantMessages.metadata}->'usage'->>'inputTokens')::bigint, 0) + coalesce((${assistantMessages.metadata}->'usage'->>'outputTokens')::bigint, 0)), 0)`,
    })
    .from(assistantMessages)
    .innerJoin(assistantThreads, eq(assistantThreads.id, assistantMessages.threadId))
    .where(and(gte(assistantMessages.createdAt, input.from), lt(assistantMessages.createdAt, input.to)))
    .groupBy(assistantThreads.staffId);
  return new Map(rows.map((r) => [r.staffId, Number(r.tokens)]));
}

/** Thresholds already notified for a scope and month (the `consumo_limite` rows of any admin). */
export async function listNotifiedThresholds(input: { scope: string | null; month: string; thresholds: number[] }): Promise<number[]> {
  if (input.thresholds.length === 0) return [];
  const keys = input.thresholds.map((t) => usageLimitDedupeKey(input.scope, input.month, t));
  const rows = await db
    .selectDistinct({ key: notifications.dedupeKey })
    .from(notifications)
    .where(and(eq(notifications.kind, "consumo_limite"), inArray(notifications.dedupeKey, keys)));
  const seen = new Set(rows.map((r) => r.key));
  return input.thresholds.filter((t) => seen.has(usageLimitDedupeKey(input.scope, input.month, t)));
}

/** Active administrators: the recipients of the limit alerts. */
export async function listAdminStaffIds(): Promise<string[]> {
  const rows = await db
    .select({ id: staff.id, role: staff.role, email: staff.email })
    .from(staff)
    .where(and(eq(staff.active, true), isNull(staff.deletedAt), isNull(staff.accessRevokedAt)));
  return rows.filter((r) => staffAccessRole(r.role, r.email) === "Administrador").map((r) => r.id);
}
