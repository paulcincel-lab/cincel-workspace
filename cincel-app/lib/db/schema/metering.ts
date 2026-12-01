import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { billingSnapshotStatus, core, stamps, usageVisibilityOverride } from "./_schema";
import { staff } from "./people";

/**
 * The cached answer of the external billing and metering service (#1187).
 * Cincel never calculates billing itself; this is the last known snapshot,
 * served as `stale` when the service is down. No card or tax data is stored.
 */
export const billingSnapshots = core.table(
  "billing_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    /** Plan, line items and invoices, validated with zod before it is stored. */
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
    status: billingSnapshotStatus("status").notNull().default("ok"),
    ...stamps,
  },
  (t) => [
    check("billing_snapshots_period_check", sql`${t.periodEnd} >= ${t.periodStart}`),
    uniqueIndex("billing_snapshots_period_uq").on(t.periodStart, t.periodEnd),
  ]
);

/**
 * Usage per person, day, feature and model, imported hourly by the
 * `sync-metering` cron job (#1187). The unique key makes the import
 * idempotent.
 */
export const usageDaily = core.table(
  "usage_daily",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    day: date("day").notNull(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    /** `asistente | correo | resumenes | importacion` (see `USAGE_FEATURES`). */
    feature: text("feature").notNull(),
    model: text("model").notNull(),
    inputTokens: bigint("input_tokens", { mode: "number" }).notNull().default(0),
    outputTokens: bigint("output_tokens", { mode: "number" }).notNull().default(0),
    costMxn: numeric("cost_mxn", { precision: 14, scale: 4, mode: "number" }).notNull().default(0),
    ...stamps,
  },
  (t) => [
    check("usage_daily_tokens_check", sql`${t.inputTokens} >= 0 and ${t.outputTokens} >= 0 and ${t.costMxn} >= 0`),
    uniqueIndex("usage_daily_key_uq").on(t.day, t.staffId, t.feature, t.model),
    index("idx_usage_daily_staff_day").on(t.staffId, t.day),
  ]
);

/**
 * Per-person override of the "who can see their own usage" policy (#1190).
 * No row = "Hereda del rol". The policy itself is `app_settings('usage_visibility')`.
 */
export const staffUsageVisibility = core.table("staff_usage_visibility", {
  staffId: uuid("staff_id")
    .primaryKey()
    .references(() => staff.id, { onDelete: "cascade" }),
  override: usageVisibilityOverride("override").notNull(),
  ...stamps,
});

/**
 * Monthly token limits (#1191): one row with `staff_id = null` for the
 * workspace and optional rows per person. The once-per-threshold-per-month
 * dedupe rides on `notifications.dedupe_key` (`consumo_limite:<scope>:<month>:<threshold>`),
 * which is already unique per recipient.
 */
export const usageLimits = core.table(
  "usage_limits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Null = the workspace limit. */
    staffId: uuid("staff_id").references(() => staff.id, { onDelete: "cascade" }),
    monthlyTokens: bigint("monthly_tokens", { mode: "number" }).notNull(),
    /** Percentages of the limit that raise an alert. */
    alertAt: integer("alert_at").array().notNull().default(sql`'{80,100}'::integer[]`),
    stopOnLimit: boolean("stop_on_limit").notNull().default(false),
    ...stamps,
  },
  (t) => [
    check("usage_limits_tokens_check", sql`${t.monthlyTokens} > 0`),
    // One workspace row and one row per person.
    uniqueIndex("usage_limits_scope_uq").on(sql`coalesce(${t.staffId}, '00000000-0000-0000-0000-000000000000'::uuid)`),
  ]
);
