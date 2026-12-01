import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  core,
  holidayKind,
  stamps,
  vacationDuration,
  vacationHalf,
  vacationKind,
  vacationLedgerKind,
  vacationStatus,
} from "./_schema";
import { staff } from "./people";
import { driveFiles } from "./shared";

/**
 * Types of absence (#1192), managed in Ajustes › Administración › Vacaciones.
 * It supersedes the `vacation_kind` enum, which stays for the old code paths:
 * `legacy_kind` maps each old kind to exactly one type, and `vacation_requests`
 * keeps `kind` in sync with `absence_type_id`. The six seed types are inserted
 * idempotently by the migration (by `key`).
 */
export const absenceTypes = core.table(
  "absence_types",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Stable machine key of a seed type (`vacaciones`, `permiso_con_goce`, …); free for admin-made types. */
    key: text("key").notNull(),
    name: text("name").notNull(),
    paid: boolean("paid").notNull().default(true),
    /** The days come off the vacation balance. */
    deductsVacation: boolean("deducts_vacation").notNull().default(false),
    requiresAttachment: boolean("requires_attachment").notNull().default(false),
    allowsHalfDay: boolean("allows_half_day").notNull().default(false),
    allowsHours: boolean("allows_hours").notNull().default(false),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    /** The old `vacation_kind` this type stands for; null for the types that did not exist before. */
    legacyKind: vacationKind("legacy_kind"),
    ...stamps,
  },
  (t) => [
    unique("absence_types_key_uq").on(t.key),
    uniqueIndex("absence_types_legacy_kind_uq").on(t.legacyKind).where(sql`${t.legacyKind} is not null`),
  ]
);

/**
 * Vacation / absence requests (BE §3.9). `days` = working days in the range
 * (without weekends and holidays; a half day is 0.5), computed on insert.
 * `days` is numeric(5,2) and is read as a number in code.
 */
export const vacationRequests = core.table(
  "vacation_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    fromDate: date("from_date").notNull(),
    toDate: date("to_date").notNull(),
    /** Stays and stays in sync with `absence_type_id` (a trigger keeps them aligned). */
    kind: vacationKind("kind").notNull(),
    comment: text("comment").notNull().default(""),
    days: numeric("days", { precision: 5, scale: 2, mode: "number" }).notNull(),
    status: vacationStatus("status").notNull().default("pendiente"),
    decidedBy: uuid("decided_by").references(() => staff.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    // Vacaciones robustas (#1192).
    absenceTypeId: uuid("absence_type_id").references(() => absenceTypes.id, { onDelete: "restrict" }),
    duration: vacationDuration("duration").notNull().default("dia"),
    /** Only for `duration = 'medio_dia'`. */
    half: vacationHalf("half"),
    /** Only for `duration = 'horas'`. */
    fromTime: time("from_time"),
    toTime: time("to_time"),
    attachmentId: uuid("attachment_id").references(() => driveFiles.id, { onDelete: "set null" }),
    secondDecidedBy: uuid("second_decided_by").references(() => staff.id, { onDelete: "set null" }),
    secondDecidedAt: timestamp("second_decided_at", { withTimezone: true }),
    ...stamps,
  },
  (t) => [
    check("vacation_requests_range_check", sql`${t.toDate} >= ${t.fromDate}`),
    check("vacation_requests_days_check", sql`${t.days} > 0`),
    check("vacation_requests_half_check", sql`${t.half} is null or ${t.duration} = 'medio_dia'`),
    check(
      "vacation_requests_hours_check",
      sql`(${t.fromTime} is null and ${t.toTime} is null) or (${t.duration} = 'horas' and ${t.toTime} > ${t.fromTime})`
    ),
    index("idx_vacation_requests_staff").on(t.staffId, t.fromDate),
    index("idx_vacation_requests_decided_by").on(t.decidedBy),
    index("idx_vacation_requests_absence_type").on(t.absenceTypeId),
    index("idx_vacation_requests_range")
      .on(t.fromDate, t.toDate)
      .where(sql`${t.status} in ('pendiente','aprobada')`),
  ]
);

/**
 * The auditable vacation balance (#1192): the balance is the sum of the
 * ledger, so every number can be explained. `source_key` makes the daily
 * cron idempotent (`otorgado:<staff>:<anniversary>`).
 */
export const vacationLedger = core.table(
  "vacation_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    kind: vacationLedgerKind("kind").notNull(),
    /** Signed: grants and carry-over are positive, taken and expired are negative. */
    days: numeric("days", { precision: 6, scale: 2, mode: "number" }).notNull(),
    /** The day the row counts from. */
    effectiveOn: date("effective_on").notNull(),
    /** Carry-over rows expire on this day. */
    expiresOn: date("expires_on"),
    requestId: uuid("request_id").references(() => vacationRequests.id, { onDelete: "set null" }),
    /** Required for `ajuste` rows. */
    reason: text("reason"),
    createdBy: uuid("created_by").references(() => staff.id, { onDelete: "set null" }),
    sourceKey: text("source_key"),
    ...stamps,
  },
  (t) => [
    check("vacation_ledger_days_check", sql`${t.days} <> 0`),
    check("vacation_ledger_adjust_reason_check", sql`${t.kind} <> 'ajuste' or nullif(btrim(${t.reason}), '') is not null`),
    uniqueIndex("vacation_ledger_source_key_uq").on(t.sourceKey).where(sql`${t.sourceKey} is not null`),
    index("idx_vacation_ledger_staff").on(t.staffId, t.effectiveOn),
    index("idx_vacation_ledger_request").on(t.requestId),
  ]
);

/** Statutory and company holidays (#1192); working-day counts leave them out. */
export const holidays = core.table(
  "holidays",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    date: date("date").notNull(),
    name: text("name").notNull(),
    kind: holidayKind("kind").notNull(),
    /** Company days can be half days (counted as 0.5). */
    halfDay: boolean("half_day").notNull().default(false),
    ...stamps,
  },
  (t) => [unique("holidays_date_kind_uq").on(t.date, t.kind), index("idx_holidays_date").on(t.date)]
);
