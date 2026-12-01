import "server-only";

import { and, asc, eq, gte, inArray, isNull, lte, sql, type SQL } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { positions, staff, staffPositions, usageDaily } from "@/lib/db/schema";
import type { UsageFeature, UsageGroupBy, UsageRow } from "@/lib/metering/types";
import type { StaffLabel } from "@/lib/metering/usage-report";

/**
 * Reads of the Consumo report (#1189): SQL aggregation over `usage_daily`
 * (group by day, person, function and model); nothing is summed in the
 * browser. Authorization is the caller's (`canViewUsage`).
 */

export type UsageAggregateFilter = {
  from: string;
  to: string;
  staffId?: string | null;
  feature?: UsageFeature | null;
  model?: string | null;
};

function whereOf(filter: UsageAggregateFilter): SQL | undefined {
  const conditions: SQL[] = [gte(usageDaily.day, filter.from), lte(usageDaily.day, filter.to)];
  if (filter.staffId) conditions.push(eq(usageDaily.staffId, filter.staffId));
  if (filter.feature) conditions.push(eq(usageDaily.feature, filter.feature));
  if (filter.model) conditions.push(eq(usageDaily.model, filter.model));
  return and(...conditions);
}

/** `usage_daily` summed and grouped by `groupBy`; the grouped fields are set, the others null. */
export async function aggregateUsageDaily(filter: UsageAggregateFilter & { groupBy: UsageGroupBy[] }): Promise<UsageRow[]> {
  const has = (g: UsageGroupBy) => filter.groupBy.includes(g);
  const columns = [
    has("day") ? usageDaily.day : null,
    has("staff") ? usageDaily.staffId : null,
    has("feature") ? usageDaily.feature : null,
    has("model") ? usageDaily.model : null,
  ].filter((c) => c !== null);

  const query = db
    .select({
      day: has("day") ? usageDaily.day : sql<string | null>`null`,
      staffId: has("staff") ? usageDaily.staffId : sql<string | null>`null`,
      feature: has("feature") ? usageDaily.feature : sql<string | null>`null`,
      model: has("model") ? usageDaily.model : sql<string | null>`null`,
      inputTokens: sql<number>`coalesce(sum(${usageDaily.inputTokens}), 0)`.mapWith(Number),
      outputTokens: sql<number>`coalesce(sum(${usageDaily.outputTokens}), 0)`.mapWith(Number),
      costMxn: sql<number>`coalesce(sum(${usageDaily.costMxn}), 0)`.mapWith(Number),
    })
    .from(usageDaily)
    .where(whereOf(filter))
    .$dynamic();
  const grouped = columns.length > 0 ? query.groupBy(...columns) : query;
  const rows = await (has("day") ? grouped.orderBy(asc(usageDaily.day)) : grouped);
  return rows.map((row) => ({
    day: row.day as string | null,
    staffId: row.staffId as string | null,
    feature: row.feature as UsageFeature | null,
    model: row.model as string | null,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    costMxn: row.costMxn,
  }));
}

/** The people and models with usage in a period, before the person, function and model filters. */
export async function listUsageOptions(range: { from: string; to: string }): Promise<{ staffIds: string[]; models: string[] }> {
  const [people, models] = await Promise.all([
    db.selectDistinct({ id: usageDaily.staffId }).from(usageDaily).where(whereOf(range)),
    db.selectDistinct({ model: usageDaily.model }).from(usageDaily).where(whereOf(range)),
  ]);
  return { staffIds: people.map((p) => p.id), models: models.map((m) => m.model) };
}

/** Name, first puesto and access role of each person (deleted people too: their usage stays in the history). */
export async function listStaffLabels(ids: string[]): Promise<StaffLabel[]> {
  if (ids.length === 0) return [];
  const people = await db
    .select({ id: staff.id, name: staff.name, lastName: staff.lastName, role: staff.role })
    .from(staff)
    .where(inArray(staff.id, ids));
  const puestos = await db
    .select({ staffId: staffPositions.staffId, name: positions.name })
    .from(staffPositions)
    .innerJoin(positions, eq(positions.id, staffPositions.positionId))
    .where(and(inArray(staffPositions.staffId, ids), isNull(positions.deletedAt)))
    .orderBy(asc(positions.sortOrder), asc(positions.name));
  const firstPuesto = new Map<string, string>();
  for (const p of puestos) if (!firstPuesto.has(p.staffId)) firstPuesto.set(p.staffId, p.name);
  return people.map((p) => ({
    id: p.id,
    name: [p.name, p.lastName].filter(Boolean).join(" "),
    puesto: firstPuesto.get(p.id) ?? null,
    role: p.role,
  }));
}

/** The rows of the CSV export: one per day, person, function and model. */
export async function listUsageForExport(filter: UsageAggregateFilter): Promise<UsageRow[]> {
  return aggregateUsageDaily({ ...filter, groupBy: ["day", "staff", "feature", "model"] });
}
