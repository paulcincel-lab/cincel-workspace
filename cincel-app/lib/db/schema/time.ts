import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  core,
  locationVerification,
  stamps,
  timeEntrySource,
  workLocationKind,
  workSiteKind,
} from "./_schema";
import { staff } from "./people";
import { projects } from "./projects";

/** One pause inside a time entry; `to` is null while the pause is open. */
export type TimeEntryPause = { from: string; to: string | null };

/**
 * Control de horario entries (BE §3.8). Never deleted; corrections are a
 * `history_events` row of entity `time_entry`. At most one open entry per
 * staff (`time_entries_one_open_uq`).
 */
export const timeEntries = core.table(
  "time_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    /** Local date in America/Mexico_City. */
    workDate: date("work_date").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    pauses: jsonb("pauses").$type<TimeEntryPause[]>().notNull().default(sql`'[]'::jsonb`),
    source: timeEntrySource("source").notNull(),
    /** 'user' | 'auto_close' | null while open. */
    closedBy: text("closed_by"),
    flagged: boolean("flagged").notNull().default(false),
    note: text("note"),
    /** Where the first segment took place (#1193), so list queries need no join; null = "Sin ubicación". */
    locationKind: workLocationKind("location_kind"),
    ...stamps,
  },
  (t) => [
    check("time_entries_order_check", sql`${t.endedAt} is null or ${t.endedAt} >= ${t.startedAt}`),
    check("time_entries_closed_by_check", sql`(${t.endedAt} is null) = (${t.closedBy} is null)`),
    uniqueIndex("time_entries_one_open_uq").on(t.staffId).where(sql`${t.endedAt} is null`),
    index("idx_time_entries_staff_date").on(t.staffId, t.workDate),
    index("idx_time_entries_date").on(t.workDate),
  ]
);

/**
 * Company offices and obras where a jornada can take place (#1193). The
 * site's own `lat`/`lng` feed the optional radius check; a person's
 * coordinates are never stored.
 */
export const workSites = core.table(
  "work_sites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    address: text("address"),
    kind: workSiteKind("kind").notNull(),
    /** The project an `obra` site belongs to (Proyectos with an address). */
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    /** Verification radius in meters. */
    radiusM: integer("radius_m").notNull().default(150),
    lat: numeric("lat", { precision: 9, scale: 6, mode: "number" }),
    lng: numeric("lng", { precision: 9, scale: 6, mode: "number" }),
    active: boolean("active").notNull().default(true),
    ...stamps,
  },
  (t) => [
    check("work_sites_radius_check", sql`${t.radiusM} > 0`),
    check("work_sites_lat_check", sql`${t.lat} is null or ${t.lat} between -90 and 90`),
    check("work_sites_lng_check", sql`${t.lng} is null or ${t.lng} between -180 and 180`),
    uniqueIndex("work_sites_project_uq").on(t.projectId).where(sql`${t.projectId} is not null`),
    index("idx_work_sites_active").on(t.active, t.kind),
  ]
);

/**
 * One stretch of a jornada at one location (#1193). Starting, changing the
 * location and ending a jornada produce contiguous segments; pauses stay on
 * `time_entries.pauses`. At most one open segment per entry.
 */
export const timeEntrySegments = core.table(
  "time_entry_segments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    timeEntryId: uuid("time_entry_id")
      .notNull()
      .references(() => timeEntries.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    locationKind: workLocationKind("location_kind").notNull(),
    siteId: uuid("site_id").references(() => workSites.id, { onDelete: "set null" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    /** Free text for `otro` ("Visita a proveedor"). */
    otherLabel: text("other_label"),
    verification: locationVerification("verification").notNull().default("sin_verificar"),
    source: timeEntrySource("source").notNull(),
    ...stamps,
  },
  (t) => [
    check("time_entry_segments_order_check", sql`${t.endedAt} is null or ${t.endedAt} >= ${t.startedAt}`),
    uniqueIndex("time_entry_segments_one_open_uq").on(t.timeEntryId).where(sql`${t.endedAt} is null`),
    index("idx_time_entry_segments_entry").on(t.timeEntryId, t.startedAt),
    index("idx_time_entry_segments_site").on(t.siteId),
    index("idx_time_entry_segments_project").on(t.projectId),
  ]
);

/** Defaults per person (#1193): a default location and the home office days allowed per week (reported, never blocked). */
export const staffWorkDefaults = core.table(
  "staff_work_defaults",
  {
    staffId: uuid("staff_id")
      .primaryKey()
      .references(() => staff.id, { onDelete: "cascade" }),
    defaultKind: workLocationKind("default_kind"),
    defaultSiteId: uuid("default_site_id").references(() => workSites.id, { onDelete: "set null" }),
    homeOfficeDaysPerWeek: smallint("home_office_days_per_week"),
    ...stamps,
  },
  (t) => [
    check(
      "staff_work_defaults_home_days_check",
      sql`${t.homeOfficeDaysPerWeek} is null or ${t.homeOfficeDaysPerWeek} between 0 and 7`
    ),
    index("idx_staff_work_defaults_site").on(t.defaultSiteId),
  ]
);
