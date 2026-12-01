// @vitest-environment node
/**
 * The next7 contracts migration (#1197, #1187 to #1193): one additive,
 * backward-compatible migration that applies on a database with data in it.
 * Existing projects, requests and balances stay the same; the backfills are
 * idempotent; the one-open-segment and kind-sync rules hold.
 *
 * Runs only when TEST_DATABASE_URL is set and its role may create databases.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  canCreateDatabases,
  cleanupTempDirs,
  createScratch,
  dropScratch,
  inRollback,
  migrateBefore,
  migrateThrough,
  violated,
  type Scratch,
} from "./redesign-test-helpers";

const TAG_SUFFIX = "_next7_contracts";

function migrationTag(): string {
  const journal = JSON.parse(readFileSync(join(__dirname, "meta/_journal.json"), "utf8")) as { entries: { tag: string }[] };
  const entry = journal.entries.find((e) => e.tag.endsWith(TAG_SUFFIX));
  if (!entry) throw new Error("next7 contracts migration not in the journal");
  return entry.tag;
}

const canCreate = await canCreateDatabases();

describe.skipIf(!canCreate)("next7 contracts migration (scratch database)", () => {
  let scratch: Scratch;
  let sql: postgres.Sql;
  let staffId: string;
  let requestIds: string[];

  beforeAll(async () => {
    scratch = await createScratch("next7");
    sql = scratch.sql;
    await migrateBefore(sql, migrationTag());

    const [staff] = await sql`insert into core.staff (name) values ('Ana Prueba') returning id`;
    staffId = staff.id as string;
    for (const type of ["Residencial", "  COMERCIAL ", "Oficinas", "Oficina", "Casa de campo", "Residéncial"]) {
      await sql`insert into core.projects (name, project_type) values (${`Proyecto ${type.trim()}`}, ${type})`;
    }
    await sql`insert into core.projects (name) values ('Sin tipo')`;
    const inserted = await sql`insert into core.vacation_requests (staff_id, from_date, to_date, kind, days, status) values
      (${staffId}, '2026-03-02', '2026-03-06', 'vacaciones', 5, 'aprobada'),
      (${staffId}, '2026-04-06', '2026-04-07', 'personal', 2, 'pendiente'),
      (${staffId}, '2026-05-04', '2026-05-04', 'enfermedad', 1, 'aprobada') returning id`;
    requestIds = inserted.map((r) => r.id as string);

    await migrateThrough(sql, migrationTag());
  }, 180_000);

  afterAll(async () => {
    await dropScratch(scratch);
    cleanupTempDirs();
  }, 60_000);

  it("adds the enum values and the new enums", async () => {
    const values = async (name: string) =>
      (await sql`select e.enumlabel from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = ${name} order by e.enumsortorder`).map(
        (r) => r.enumlabel as string,
      );
    expect(await values("project_status")).toEqual(["activo", "pausado", "completado", "cancelado", "prospecto"]);
    expect(await values("notification_kind")).toContain("consumo_limite");
    expect(await values("vacation_status")).toContain("en_segunda_revision");
    expect(await values("prospect_stage")).toEqual(["en_revision", "propuesta_enviada", "seguimiento"]);
    expect(await values("project_kind")).toEqual(["residencial", "comercial", "oficinas", "otro"]);
    expect(await values("project_scope")).toEqual(["diseno", "construccion", "diseno_construccion", "decoracion"]);
    expect(await values("work_location_kind")).toEqual(["oficina", "home_office", "obra", "otro"]);
  });

  it("creates the tables and keeps the old columns", async () => {
    const rows = await sql`select table_name from information_schema.tables where table_schema = 'core'`;
    const names = new Set(rows.map((r) => r.table_name as string));
    for (const table of [
      "drive_thumbs",
      "billing_snapshots",
      "usage_daily",
      "staff_usage_visibility",
      "usage_limits",
      "absence_types",
      "vacation_ledger",
      "holidays",
      "time_entry_segments",
      "work_sites",
      "staff_work_defaults",
    ]) {
      expect(names.has(table), table).toBe(true);
    }
    const [kind] = await sql`select 1 as ok from information_schema.columns where table_schema = 'core' and table_name = 'vacation_requests' and column_name = 'kind'`;
    expect(kind).toBeDefined();
  });

  it("backfills project_kind from project_type without touching project_type", async () => {
    const rows = await sql`select project_type, project_kind from core.projects order by name`;
    const byType = new Map(rows.map((r) => [(r.project_type as string | null)?.trim() ?? null, r.project_kind as string | null]));
    expect(byType.get("Residencial")).toBe("residencial");
    expect(byType.get("COMERCIAL")).toBe("comercial");
    expect(byType.get("Oficinas")).toBe("oficinas");
    expect(byType.get("Oficina")).toBe("oficinas");
    expect(byType.get("Residéncial")).toBe("residencial");
    expect(byType.get("Casa de campo")).toBeNull();
    expect(byType.get(null)).toBeNull();
    expect(rows.map((r) => r.project_type).filter(Boolean)).toContain("  COMERCIAL ");
  });

  it("seeds the six absence types once and maps the old kinds", async () => {
    const types = await sql`select key, legacy_kind from core.absence_types order by sort_order`;
    expect(types.map((t) => t.key)).toEqual([
      "vacaciones",
      "permiso_con_goce",
      "permiso_sin_goce",
      "incapacidad_imss",
      "maternidad_paternidad",
      "dia_compensatorio",
    ]);
    expect(types.filter((t) => t.legacy_kind !== null).map((t) => t.legacy_kind)).toEqual(["vacaciones", "personal", "enfermedad"]);
  });

  it("keeps existing requests and their balance numbers unchanged and gives them a type", async () => {
    const rows = await sql`select r.kind, r.days, r.status, t.legacy_kind from core.vacation_requests r
      left join core.absence_types t on t.id = r.absence_type_id order by r.from_date`;
    expect(rows.map((r) => [r.kind, Number(r.days), r.status, r.legacy_kind])).toEqual([
      ["vacaciones", 5, "aprobada", "vacaciones"],
      ["personal", 2, "pendiente", "personal"],
      ["enfermedad", 1, "aprobada", "enfermedad"],
    ]);
    expect(requestIds).toHaveLength(3);
  });

  it("stores half days in numeric(5,2) and keeps kind in sync with the type", async () => {
    await inRollback(sql, async (tx) => {
      const [half] = await tx`insert into core.vacation_requests (staff_id, from_date, to_date, kind, days, duration, half)
        values (${staffId}, '2026-06-01', '2026-06-01', 'vacaciones', 0.5, 'medio_dia', 'am') returning days, absence_type_id`;
      expect(Number(half.days)).toBe(0.5);
      expect(half.absence_type_id).not.toBeNull();
      const [incap] = await tx`select id from core.absence_types where key = 'incapacidad_imss'`;
      const [synced] = await tx`insert into core.vacation_requests (staff_id, from_date, to_date, kind, days, absence_type_id)
        values (${staffId}, '2026-06-02', '2026-06-02', 'vacaciones', 1, ${incap.id}) returning kind`;
      expect(synced.kind).toBe("enfermedad");
      expect(
        await violated(tx, (sp) => sp`insert into core.vacation_requests (staff_id, from_date, to_date, kind, days, half)
          values (${staffId}, '2026-06-03', '2026-06-03', 'vacaciones', 1, 'pm')`),
      ).toBe("vacation_requests_half_check");
    });
  });

  it("requires a reason for ledger adjustments and makes the grants idempotent", async () => {
    await inRollback(sql, async (tx) => {
      expect(
        await violated(tx, (sp) => sp`insert into core.vacation_ledger (staff_id, kind, days, effective_on) values (${staffId}, 'ajuste', 1, '2026-01-01')`),
      ).toBe("vacation_ledger_adjust_reason_check");
      await tx`insert into core.vacation_ledger (staff_id, kind, days, effective_on, source_key) values (${staffId}, 'otorgado', 12, '2026-01-01', 'otorgado:x:2026-01-01')`;
      expect(
        await violated(tx, (sp) => sp`insert into core.vacation_ledger (staff_id, kind, days, effective_on, source_key) values (${staffId}, 'otorgado', 12, '2026-01-01', 'otorgado:x:2026-01-01')`),
      ).toBe("vacation_ledger_source_key_uq");
    });
  });

  it("allows one open segment per time entry", async () => {
    await inRollback(sql, async (tx) => {
      const [entry] = await tx`insert into core.time_entries (staff_id, work_date, started_at, source) values (${staffId}, '2026-12-01', '2026-12-01T15:00:00Z', 'sidebar') returning id`;
      await tx`insert into core.time_entry_segments (time_entry_id, started_at, location_kind, source) values (${entry.id}, '2026-12-01T15:00:00Z', 'oficina', 'sidebar')`;
      expect(
        await violated(tx, (sp) => sp`insert into core.time_entry_segments (time_entry_id, started_at, location_kind, source) values (${entry.id}, '2026-12-01T17:00:00Z', 'obra', 'sidebar')`),
      ).toBe("time_entry_segments_one_open_uq");
      await tx`update core.time_entry_segments set ended_at = '2026-12-01T17:00:00Z' where time_entry_id = ${entry.id}`;
      await tx`insert into core.time_entry_segments (time_entry_id, started_at, location_kind, source) values (${entry.id}, '2026-12-01T17:00:00Z', 'obra', 'sidebar')`;
    });
  });

  it("keeps one workspace limit and one usage row per person, day, feature and model", async () => {
    await inRollback(sql, async (tx) => {
      await tx`insert into core.usage_limits (staff_id, monthly_tokens) values (null, 1000000)`;
      expect(await violated(tx, (sp) => sp`insert into core.usage_limits (staff_id, monthly_tokens) values (null, 2000000)`)).toBe("usage_limits_scope_uq");
      const [limit] = await tx`select alert_at from core.usage_limits where staff_id is null`;
      expect(limit.alert_at).toEqual([80, 100]);
      await tx`insert into core.usage_daily (day, staff_id, feature, model) values ('2026-12-01', ${staffId}, 'asistente', 'm1')`;
      expect(
        await violated(tx, (sp) => sp`insert into core.usage_daily (day, staff_id, feature, model) values ('2026-12-01', ${staffId}, 'asistente', 'm1')`),
      ).toBe("usage_daily_key_uq");
    });
  });

  it("accepts a prospecto in the same database once the migration has committed", async () => {
    await inRollback(sql, async (tx) => {
      const [row] = await tx`insert into core.projects (name, status, prospect_stage, estimated_value_mxn) values ('Prospecto Lomas', 'prospecto', 'en_revision', 1500000) returning status`;
      expect(row.status).toBe("prospecto");
      expect(
        await violated(tx, (sp) => sp`insert into core.projects (name, next_step_note) values ('Largo', ${"x".repeat(141)})`),
      ).toBe("projects_next_step_note_check");
    });
  });
});
