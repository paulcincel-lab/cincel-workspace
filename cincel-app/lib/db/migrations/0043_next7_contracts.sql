-- Proyectos v2 (#1197), Consumo (#1187, #1190, #1191), Vacaciones (#1192) and Horario (#1193) contracts.
-- Generated with drizzle-kit generate; never renumbered (regenerate on top if another migration lands first).
-- Additive and backward compatible: nothing is dropped or renamed, and `vacation_requests.kind` stays.
-- Hand edits after generation:
--   * time_entry_segments.source is qualified as "core"."time_entry_source" (drizzle-kit drops the schema for
--     type names that start with "time"; the snapshot already has typeSchema core).
--   * The statements after the last generated one: idempotent seeds, backfills and the kind sync trigger.
--   * The ALTER TYPE ... ADD VALUE statements (project_status, notification_kind, vacation_status) run first and
--     no statement of this migration uses the new values (drizzle runs all pending migrations in one transaction).
CREATE TYPE "core"."billing_snapshot_status" AS ENUM('ok', 'stale', 'error');--> statement-breakpoint
CREATE TYPE "core"."holiday_kind" AS ENUM('ley', 'empresa');--> statement-breakpoint
CREATE TYPE "core"."location_verification" AS ENUM('sin_verificar', 'dentro', 'fuera');--> statement-breakpoint
CREATE TYPE "core"."project_kind" AS ENUM('residencial', 'comercial', 'oficinas', 'otro');--> statement-breakpoint
CREATE TYPE "core"."project_scope" AS ENUM('diseno', 'construccion', 'diseno_construccion', 'decoracion');--> statement-breakpoint
CREATE TYPE "core"."prospect_stage" AS ENUM('en_revision', 'propuesta_enviada', 'seguimiento');--> statement-breakpoint
CREATE TYPE "core"."usage_visibility_override" AS ENUM('siempre', 'nunca');--> statement-breakpoint
CREATE TYPE "core"."vacation_duration" AS ENUM('dia', 'medio_dia', 'horas');--> statement-breakpoint
CREATE TYPE "core"."vacation_half" AS ENUM('am', 'pm');--> statement-breakpoint
CREATE TYPE "core"."vacation_ledger_kind" AS ENUM('otorgado', 'tomado', 'ajuste', 'arrastre', 'vence');--> statement-breakpoint
CREATE TYPE "core"."work_location_kind" AS ENUM('oficina', 'home_office', 'obra', 'otro');--> statement-breakpoint
CREATE TYPE "core"."work_site_kind" AS ENUM('oficina', 'obra');--> statement-breakpoint
ALTER TYPE "core"."notification_kind" ADD VALUE 'consumo_limite';--> statement-breakpoint
ALTER TYPE "core"."project_status" ADD VALUE 'prospecto';--> statement-breakpoint
ALTER TYPE "core"."vacation_status" ADD VALUE 'en_segunda_revision';--> statement-breakpoint
CREATE TABLE "core"."drive_thumbs" (
	"drive_file_id" text NOT NULL,
	"width" integer NOT NULL,
	"content_type" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"etag" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "drive_thumbs_drive_file_id_width_pk" PRIMARY KEY("drive_file_id","width"),
	CONSTRAINT "drive_thumbs_width_check" CHECK ("core"."drive_thumbs"."width" > 0)
);
--> statement-breakpoint
CREATE TABLE "core"."staff_work_defaults" (
	"staff_id" uuid PRIMARY KEY NOT NULL,
	"default_kind" "core"."work_location_kind",
	"default_site_id" uuid,
	"home_office_days_per_week" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_work_defaults_home_days_check" CHECK ("core"."staff_work_defaults"."home_office_days_per_week" is null or "core"."staff_work_defaults"."home_office_days_per_week" between 0 and 7)
);
--> statement-breakpoint
CREATE TABLE "core"."time_entry_segments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"time_entry_id" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"location_kind" "core"."work_location_kind" NOT NULL,
	"site_id" uuid,
	"project_id" uuid,
	"other_label" text,
	"verification" "core"."location_verification" DEFAULT 'sin_verificar' NOT NULL,
	"source" "core"."time_entry_source" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "time_entry_segments_order_check" CHECK ("core"."time_entry_segments"."ended_at" is null or "core"."time_entry_segments"."ended_at" >= "core"."time_entry_segments"."started_at")
);
--> statement-breakpoint
CREATE TABLE "core"."work_sites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"kind" "core"."work_site_kind" NOT NULL,
	"project_id" uuid,
	"radius_m" integer DEFAULT 150 NOT NULL,
	"lat" numeric(9, 6),
	"lng" numeric(9, 6),
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_sites_radius_check" CHECK ("core"."work_sites"."radius_m" > 0),
	CONSTRAINT "work_sites_lat_check" CHECK ("core"."work_sites"."lat" is null or "core"."work_sites"."lat" between -90 and 90),
	CONSTRAINT "work_sites_lng_check" CHECK ("core"."work_sites"."lng" is null or "core"."work_sites"."lng" between -180 and 180)
);
--> statement-breakpoint
CREATE TABLE "core"."absence_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"paid" boolean DEFAULT true NOT NULL,
	"deducts_vacation" boolean DEFAULT false NOT NULL,
	"requires_attachment" boolean DEFAULT false NOT NULL,
	"allows_half_day" boolean DEFAULT false NOT NULL,
	"allows_hours" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"legacy_kind" "core"."vacation_kind",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "absence_types_key_uq" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "core"."holidays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"date" date NOT NULL,
	"name" text NOT NULL,
	"kind" "core"."holiday_kind" NOT NULL,
	"half_day" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "holidays_date_kind_uq" UNIQUE("date","kind")
);
--> statement-breakpoint
CREATE TABLE "core"."vacation_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"kind" "core"."vacation_ledger_kind" NOT NULL,
	"days" numeric(6, 2) NOT NULL,
	"effective_on" date NOT NULL,
	"expires_on" date,
	"request_id" uuid,
	"reason" text,
	"created_by" uuid,
	"source_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vacation_ledger_days_check" CHECK ("core"."vacation_ledger"."days" <> 0),
	CONSTRAINT "vacation_ledger_adjust_reason_check" CHECK ("core"."vacation_ledger"."kind" <> 'ajuste' or nullif(btrim("core"."vacation_ledger"."reason"), '') is not null)
);
--> statement-breakpoint
CREATE TABLE "core"."billing_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"payload" jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "core"."billing_snapshot_status" DEFAULT 'ok' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_snapshots_period_check" CHECK ("core"."billing_snapshots"."period_end" >= "core"."billing_snapshots"."period_start")
);
--> statement-breakpoint
CREATE TABLE "core"."staff_usage_visibility" (
	"staff_id" uuid PRIMARY KEY NOT NULL,
	"override" "core"."usage_visibility_override" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "core"."usage_daily" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"day" date NOT NULL,
	"staff_id" uuid NOT NULL,
	"feature" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" bigint DEFAULT 0 NOT NULL,
	"output_tokens" bigint DEFAULT 0 NOT NULL,
	"cost_mxn" numeric(14, 4) DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usage_daily_tokens_check" CHECK ("core"."usage_daily"."input_tokens" >= 0 and "core"."usage_daily"."output_tokens" >= 0 and "core"."usage_daily"."cost_mxn" >= 0)
);
--> statement-breakpoint
CREATE TABLE "core"."usage_limits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid,
	"monthly_tokens" bigint NOT NULL,
	"alert_at" integer[] DEFAULT '{80,100}'::integer[] NOT NULL,
	"stop_on_limit" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usage_limits_tokens_check" CHECK ("core"."usage_limits"."monthly_tokens" > 0)
);
--> statement-breakpoint
ALTER TABLE "core"."vacation_requests" ALTER COLUMN "days" SET DATA TYPE numeric(5, 2);--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "prospect_stage" "core"."prospect_stage";--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "estimated_value_mxn" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "next_step_on" date;--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "next_step_note" text;--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "project_kind" "core"."project_kind";--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "surface_m2" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "scope" "core"."project_scope";--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "promoted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "cover_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "photos_folder_id" text;--> statement-breakpoint
ALTER TABLE "core"."time_entries" ADD COLUMN "location_kind" "core"."work_location_kind";--> statement-breakpoint
ALTER TABLE "core"."vacation_requests" ADD COLUMN "absence_type_id" uuid;--> statement-breakpoint
ALTER TABLE "core"."vacation_requests" ADD COLUMN "duration" "core"."vacation_duration" DEFAULT 'dia' NOT NULL;--> statement-breakpoint
ALTER TABLE "core"."vacation_requests" ADD COLUMN "half" "core"."vacation_half";--> statement-breakpoint
ALTER TABLE "core"."vacation_requests" ADD COLUMN "from_time" time;--> statement-breakpoint
ALTER TABLE "core"."vacation_requests" ADD COLUMN "to_time" time;--> statement-breakpoint
ALTER TABLE "core"."vacation_requests" ADD COLUMN "attachment_id" uuid;--> statement-breakpoint
ALTER TABLE "core"."vacation_requests" ADD COLUMN "second_decided_by" uuid;--> statement-breakpoint
ALTER TABLE "core"."vacation_requests" ADD COLUMN "second_decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "core"."staff_work_defaults" ADD CONSTRAINT "staff_work_defaults_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "core"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."staff_work_defaults" ADD CONSTRAINT "staff_work_defaults_default_site_id_work_sites_id_fk" FOREIGN KEY ("default_site_id") REFERENCES "core"."work_sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."time_entry_segments" ADD CONSTRAINT "time_entry_segments_time_entry_id_time_entries_id_fk" FOREIGN KEY ("time_entry_id") REFERENCES "core"."time_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."time_entry_segments" ADD CONSTRAINT "time_entry_segments_site_id_work_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "core"."work_sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."time_entry_segments" ADD CONSTRAINT "time_entry_segments_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "core"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."work_sites" ADD CONSTRAINT "work_sites_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "core"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."vacation_ledger" ADD CONSTRAINT "vacation_ledger_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "core"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."vacation_ledger" ADD CONSTRAINT "vacation_ledger_request_id_vacation_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "core"."vacation_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."vacation_ledger" ADD CONSTRAINT "vacation_ledger_created_by_staff_id_fk" FOREIGN KEY ("created_by") REFERENCES "core"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."staff_usage_visibility" ADD CONSTRAINT "staff_usage_visibility_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "core"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."usage_daily" ADD CONSTRAINT "usage_daily_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "core"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."usage_limits" ADD CONSTRAINT "usage_limits_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "core"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_staff_work_defaults_site" ON "core"."staff_work_defaults" USING btree ("default_site_id");--> statement-breakpoint
CREATE UNIQUE INDEX "time_entry_segments_one_open_uq" ON "core"."time_entry_segments" USING btree ("time_entry_id") WHERE "core"."time_entry_segments"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "idx_time_entry_segments_entry" ON "core"."time_entry_segments" USING btree ("time_entry_id","started_at");--> statement-breakpoint
CREATE INDEX "idx_time_entry_segments_site" ON "core"."time_entry_segments" USING btree ("site_id");--> statement-breakpoint
CREATE INDEX "idx_time_entry_segments_project" ON "core"."time_entry_segments" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "work_sites_project_uq" ON "core"."work_sites" USING btree ("project_id") WHERE "core"."work_sites"."project_id" is not null;--> statement-breakpoint
CREATE INDEX "idx_work_sites_active" ON "core"."work_sites" USING btree ("active","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "absence_types_legacy_kind_uq" ON "core"."absence_types" USING btree ("legacy_kind") WHERE "core"."absence_types"."legacy_kind" is not null;--> statement-breakpoint
CREATE INDEX "idx_holidays_date" ON "core"."holidays" USING btree ("date");--> statement-breakpoint
CREATE UNIQUE INDEX "vacation_ledger_source_key_uq" ON "core"."vacation_ledger" USING btree ("source_key") WHERE "core"."vacation_ledger"."source_key" is not null;--> statement-breakpoint
CREATE INDEX "idx_vacation_ledger_staff" ON "core"."vacation_ledger" USING btree ("staff_id","effective_on");--> statement-breakpoint
CREATE INDEX "idx_vacation_ledger_request" ON "core"."vacation_ledger" USING btree ("request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "billing_snapshots_period_uq" ON "core"."billing_snapshots" USING btree ("period_start","period_end");--> statement-breakpoint
CREATE UNIQUE INDEX "usage_daily_key_uq" ON "core"."usage_daily" USING btree ("day","staff_id","feature","model");--> statement-breakpoint
CREATE INDEX "idx_usage_daily_staff_day" ON "core"."usage_daily" USING btree ("staff_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "usage_limits_scope_uq" ON "core"."usage_limits" USING btree (coalesce("staff_id", '00000000-0000-0000-0000-000000000000'::uuid));--> statement-breakpoint
ALTER TABLE "core"."vacation_requests" ADD CONSTRAINT "vacation_requests_absence_type_id_absence_types_id_fk" FOREIGN KEY ("absence_type_id") REFERENCES "core"."absence_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."vacation_requests" ADD CONSTRAINT "vacation_requests_attachment_id_drive_files_id_fk" FOREIGN KEY ("attachment_id") REFERENCES "core"."drive_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."vacation_requests" ADD CONSTRAINT "vacation_requests_second_decided_by_staff_id_fk" FOREIGN KEY ("second_decided_by") REFERENCES "core"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_projects_status_updated" ON "core"."projects" USING btree ("status","updated_at" DESC NULLS LAST) WHERE "core"."projects"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "idx_vacation_requests_absence_type" ON "core"."vacation_requests" USING btree ("absence_type_id");--> statement-breakpoint
ALTER TABLE "core"."projects" ADD CONSTRAINT "projects_next_step_note_check" CHECK ("core"."projects"."next_step_note" is null or char_length("core"."projects"."next_step_note") <= 140);--> statement-breakpoint
ALTER TABLE "core"."projects" ADD CONSTRAINT "projects_description_check" CHECK ("core"."projects"."description" is null or char_length("core"."projects"."description") <= 500);--> statement-breakpoint
ALTER TABLE "core"."vacation_requests" ADD CONSTRAINT "vacation_requests_half_check" CHECK ("core"."vacation_requests"."half" is null or "core"."vacation_requests"."duration" = 'medio_dia');--> statement-breakpoint
ALTER TABLE "core"."vacation_requests" ADD CONSTRAINT "vacation_requests_hours_check" CHECK (("core"."vacation_requests"."from_time" is null and "core"."vacation_requests"."to_time" is null) or ("core"."vacation_requests"."duration" = 'horas' and "core"."vacation_requests"."to_time" > "core"."vacation_requests"."from_time"));--> statement-breakpoint
-- Proyectos v2: project_kind from the free-text project_type (case and accent insensitive, exact match after
-- trimming: residencial, comercial, oficina(s)); anything else stays null and project_type is untouched.
UPDATE "core"."projects"
SET "project_kind" = CASE translate(lower(btrim("project_type")), 'áàäâãåéèëêíìïîóòöôõúùüûñç', 'aaaaaaeeeeiiiiooooouuuunc')
	WHEN 'residencial' THEN 'residencial'::"core"."project_kind"
	WHEN 'comercial' THEN 'comercial'::"core"."project_kind"
	WHEN 'oficina' THEN 'oficinas'::"core"."project_kind"
	WHEN 'oficinas' THEN 'oficinas'::"core"."project_kind"
END
WHERE "project_kind" IS NULL
	AND "project_type" IS NOT NULL
	AND translate(lower(btrim("project_type")), 'áàäâãåéèëêíìïîóòöôõúùüûñç', 'aaaaaaeeeeiiiiooooouuuunc') IN ('residencial', 'comercial', 'oficina', 'oficinas');--> statement-breakpoint
-- Vacaciones: the six seed absence types (idempotent by key). The three old kinds map to one type each.
INSERT INTO "core"."absence_types" ("key", "name", "paid", "deducts_vacation", "requires_attachment", "allows_half_day", "allows_hours", "sort_order", "legacy_kind")
VALUES
	('vacaciones', 'Vacaciones', true, true, false, true, false, 1, 'vacaciones'),
	('permiso_con_goce', 'Permiso con goce', true, false, false, true, true, 2, 'personal'),
	('permiso_sin_goce', 'Permiso sin goce', false, false, false, true, true, 3, NULL),
	('incapacidad_imss', 'Incapacidad (IMSS)', true, false, true, false, false, 4, 'enfermedad'),
	('maternidad_paternidad', 'Maternidad/Paternidad', true, false, true, false, false, 5, NULL),
	('dia_compensatorio', 'Día compensatorio', true, false, false, true, false, 6, NULL)
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
-- Existing requests get their absence type; days, status and kind are untouched (so balances do not change).
UPDATE "core"."vacation_requests" r
SET "absence_type_id" = t."id"
FROM "core"."absence_types" t
WHERE r."absence_type_id" IS NULL AND t."legacy_kind" = r."kind";--> statement-breakpoint
-- vacation_requests.kind stays and stays in sync with absence_type_id: code that only sets kind gets the type,
-- and a type with a legacy kind rewrites kind. Types with no legacy kind keep the kind the caller gave.
CREATE OR REPLACE FUNCTION "core"."vacation_requests_sync_kind"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	legacy "core"."vacation_kind";
BEGIN
	IF NEW."absence_type_id" IS NULL THEN
		SELECT t."id" INTO NEW."absence_type_id" FROM "core"."absence_types" t WHERE t."legacy_kind" = NEW."kind";
	ELSIF TG_OP = 'UPDATE'
		AND NEW."absence_type_id" IS NOT DISTINCT FROM OLD."absence_type_id"
		AND NEW."kind" IS DISTINCT FROM OLD."kind" THEN
		SELECT t."id" INTO NEW."absence_type_id" FROM "core"."absence_types" t WHERE t."legacy_kind" = NEW."kind";
	ELSE
		SELECT t."legacy_kind" INTO legacy FROM "core"."absence_types" t WHERE t."id" = NEW."absence_type_id";
		IF legacy IS NOT NULL THEN
			NEW."kind" := legacy;
		END IF;
	END IF;
	RETURN NEW;
END;
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS "vacation_requests_sync_kind" ON "core"."vacation_requests";--> statement-breakpoint
CREATE TRIGGER "vacation_requests_sync_kind" BEFORE INSERT OR UPDATE OF "kind", "absence_type_id" ON "core"."vacation_requests" FOR EACH ROW EXECUTE FUNCTION "core"."vacation_requests_sync_kind"();
