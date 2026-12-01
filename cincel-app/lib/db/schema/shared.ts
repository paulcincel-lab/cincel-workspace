import { relations, sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { core, foldedTrgm, historyEntity, historyEventKind, soft, stamps } from "./_schema";
import { staff } from "./people";
import { projects } from "./projects";

/** The one audit log; append-only (Part C.5, rule 8). */
export const historyEvents = core.table(
  "history_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entity: historyEntity("entity").notNull(),
    entityId: uuid("entity_id").notNull(),
    kind: historyEventKind("kind").notNull(),
    actorId: uuid("actor_id").references(() => staff.id, { onDelete: "set null" }),
    field: text("field"),
    beforeValue: text("before_value"),
    afterValue: text("after_value"),
    comment: text("comment"),
    eventAt: timestamp("event_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "history_events_shape_check",
      sql`(${t.kind} = 'comentario' and ${t.comment} is not null and ${t.field} is null) or (${t.kind} = 'cambio' and ${t.field} is not null and ${t.comment} is null)`
    ),
    index("idx_history_events_entity").on(t.entity, t.entityId, t.eventAt),
    index("idx_history_events_actor_id").on(t.actorId),
    // Inicio's status feeds read every change of one field since a date, across all rows of an entity.
    index("idx_history_events_change_feed").on(t.entity, t.field, t.eventAt).where(sql`${t.kind} = 'cambio'`),
  ]
);

/** Cached Google Drive metadata, shared by project_links and resource_links. */
export const driveFiles = core.table(
  "drive_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    googleFileId: text("google_file_id").notNull().unique(),
    fileName: text("file_name"),
    mimeType: text("mime_type"),
    iconLink: text("icon_link"),
    thumbnailLink: text("thumbnail_link"),
    webViewLink: text("web_view_link"),
    /** Bytes reported by Drive (`size`); null for Google-native documents and folders. */
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    /** Drive id of the folder the file sits in, when known (the "Fotos de obra" listing reads it, plan P7). */
    parentFolderId: text("parent_folder_id"),
    /** Drive `createdTime`, when known; orders "the latest photos". */
    driveCreatedAt: timestamp("drive_created_at", { withTimezone: true }),
    ...stamps,
  },
  // Workspace search compares the folded file name (lib/search/search.ts).
  (t) => [
    index("idx_drive_files_file_name_folded_trgm").using("gin", foldedTrgm(t.fileName)),
    index("idx_drive_files_parent_folder").on(t.parentFolderId, t.driveCreatedAt),
  ]
);

/** Recursos sections. */
export const resourceLinks = core.table(
  "resource_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    templateKey: text("template_key"),
    title: text("title").notNull(),
    section: text("section").notNull(),
    subsection: text("subsection"),
    linkType: text("link_type").notNull(),
    appliesTo: text("applies_to").notNull().default("general"),
    url: text("url").notNull(),
    status: text("status").notNull().default("vigente"),
    ownerId: uuid("owner_id").references(() => staff.id, { onDelete: "set null" }),
    personalForId: uuid("personal_for_id").references(() => staff.id, {
      onDelete: "set null",
    }),
    driveFileId: uuid("drive_file_id").references(() => driveFiles.id, {
      onDelete: "set null",
    }),
    /** The project a document belongs to (Biblioteca Analítico level 2); null = General (sin proyecto). */
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    sortOrder: integer("sort_order").notNull().default(0),
    ...stamps,
    ...soft,
  },
  (t) => [
    check(
      "resource_links_section_check",
      sql`${t.section} in ('mis-documentos', 'mis-favoritos', 'plantillas-diseno', 'formatos-obra', 'mis-vacaciones', 'formacion', 'empresa')`
    ),
    check(
      "resource_links_subsection_check",
      sql`${t.subsection} is null or ${t.subsection} in ('diseno', 'construccion')`
    ),
    check(
      "resource_links_link_type_check",
      sql`${t.linkType} in ('drive_folder', 'drive_file', 'web')`
    ),
    check(
      "resource_links_applies_to_check",
      sql`${t.appliesTo} in ('general', 'diseno', 'construccion', 'ambos')`
    ),
    check("resource_links_status_check", sql`${t.status} in ('vigente', 'obsoleto')`),
    index("idx_resource_links_section").on(t.section, t.subsection),
    index("idx_resource_links_status").on(t.status),
    index("idx_resource_links_owner_id").on(t.ownerId),
    index("idx_resource_links_personal_for_id").on(t.personalForId),
    index("idx_resource_links_project_id").on(t.projectId),
  ]
);

/**
 * One row per time a staff member opened a resource link (Biblioteca
 * Analítico "Aperturas 30 d"), at most one per (staff, link) every 10
 * minutes. Read only as counts; who opened a document is never shown.
 * Rows older than 13 months are pruned.
 */
export const resourceLinkOpens = core.table(
  "resource_link_opens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    resourceLinkId: uuid("resource_link_id")
      .notNull()
      .references(() => resourceLinks.id, { onDelete: "cascade" }),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_resource_link_opens_link_at").on(t.resourceLinkId, t.openedAt),
    index("idx_resource_link_opens_staff_at").on(t.staffId, t.openedAt),
  ]
);

/**
 * Old id → new id mapping for the production data cutover (rebuild Phase 9).
 * Empty on every environment until the cutover actually runs -- this table
 * is prepared ahead of time, not populated by this phase.
 *
 *   entity    -- which legacy table the row came from, e.g. "activities",
 *                "clients", "team_members" (see docs/rebuild-table-inventory.md
 *                for the full old-table → new-table mapping)
 *   legacy_id -- the row's numeric id in the old (pre-rebuild) schema
 *   row_id    -- the same row's uuid in the corresponding `core.*` table
 *
 * (entity, legacy_id) is the primary key -- one mapping per legacy row.
 */
export const legacyRefs = core.table(
  "legacy_refs",
  {
    entity: text("entity").notNull(),
    legacyId: bigint("legacy_id", { mode: "number" }).notNull(),
    rowId: uuid("row_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.entity, t.legacyId] }),
    index("idx_legacy_refs_row_id").on(t.rowId),
  ]
);

export const historyEventsRelations = relations(historyEvents, ({ one }) => ({
  actor: one(staff, { fields: [historyEvents.actorId], references: [staff.id] }),
}));

export const resourceLinksRelations = relations(resourceLinks, ({ one }) => ({
  owner: one(staff, {
    fields: [resourceLinks.ownerId],
    references: [staff.id],
    relationName: "resource_owner",
  }),
  personalFor: one(staff, {
    fields: [resourceLinks.personalForId],
    references: [staff.id],
    relationName: "resource_personal_for",
  }),
  driveFile: one(driveFiles, {
    fields: [resourceLinks.driveFileId],
    references: [driveFiles.id],
  }),
  project: one(projects, {
    fields: [resourceLinks.projectId],
    references: [projects.id],
  }),
}));

/** Company-wide settings as key → value (e.g. the primary color). */
export const appSettings = core.table("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  ...stamps,
});

// ── Cron (redesign BE §3.11, §13) ───────────────────────────────────────────

/** Lease rows for `/api/cron/tick` (review B14: replaces advisory locks). `job` = "tick" or a job name. */
export const cronLeases = core.table("cron_leases", {
  job: text("job").primaryKey(),
  lockedUntil: timestamp("locked_until", { withTimezone: true }).notNull().default(sql`'epoch'`),
  /** Random id of the holder. */
  owner: text("owner"),
});

/** One row per windowed job run; `(job, window_key)` makes a window run once. */
export const cronRuns = core.table(
  "cron_runs",
  {
    job: text("job").notNull(),
    /** Idempotency key, e.g. "daily-digest:2026-11-09". */
    windowKey: text("window_key").notNull(),
    /** 'running' | 'done' | 'failed' */
    status: text("status").notNull(),
    detail: jsonb("detail"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.job, t.windowKey] })]
);
