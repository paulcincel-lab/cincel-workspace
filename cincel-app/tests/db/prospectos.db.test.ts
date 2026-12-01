// @vitest-environment node
/**
 * Prospectos (#1210) against a real Postgres. Runs only when TEST_DATABASE_URL
 * points at a migrated database. Every row it creates carries a per-run marker
 * and is deleted afterwards.
 *
 * - Quick create: one insert, one `created` history row, status `prospecto`,
 *   stage `en_revision`, responsable = the creator, no Drive call, etapa or task.
 * - Names are unique among live prospects.
 * - Edit writes one history row per changed field; delete is soft and the undo
 *   restores it; history is never deleted.
 * - Promotion keeps the id and the history, sets `activo` and `promoted_at`,
 *   and schedules the Drive folders.
 * - The loader returns the rows with the latest activity, the KPIs and the
 *   weekly series in at most 2 statements.
 * - Without `canManageProspects` the loader returns nothing and every action
 *   answers FORBIDDEN.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;

// `lib/db/client` reads DATABASE_URL when it is first imported.
if (url) process.env.DATABASE_URL = url;

vi.mock("@/lib/auth/session", async (importOriginal) =>
  (await import("@/lib/query/test-utils")).mockSessionModule(await importOriginal()),
);

const afterCallbacks = vi.hoisted(() => [] as Array<() => unknown>);
vi.mock("next/server", () => ({ after: (cb: () => unknown) => afterCallbacks.push(cb) }));

const drive = vi.hoisted(() => ({
  syncProjectFolders: vi.fn(async () => null),
  syncProjectFolderName: vi.fn(async () => null),
  retryProjectFolders: vi.fn(async () => null),
}));
vi.mock("@/lib/google/project-folders-app", () => drive);

const run = randomUUID().slice(0, 8);

describe.skipIf(!url)("Prospectos (test DB)", async () => {
  const { and, eq, inArray } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/db/client");
  const { asViewer } = await import("@/lib/query/test-utils");
  const { countQueries } = await import("../helpers/count-queries");
  const actions = await import("@/lib/actions/prospects-actions");
  const { getProspectosPage } = await import("@/lib/actions/page-data/proyectos-v2-actions");

  const ids = { projects: [] as string[], staff: [] as string[] };
  let adminId = "";
  let colabId = "";
  const admin = () => ({ id: adminId, access: "Administrador" as const });
  const colaborador = () => ({ id: colabId, access: "Colaborador" as const });
  const filters = { q: `Pros ${run}`, stage: null, responsable: null };

  const history = (id: string) =>
    db
      .select()
      .from(schema.historyEvents)
      .where(and(eq(schema.historyEvents.entity, "project"), eq(schema.historyEvents.entityId, id)));

  beforeAll(async () => {
    const people = await db
      .insert(schema.staff)
      .values([
        { name: `Admin ${run}`, email: `admin-pros-${run}@cincel.example` },
        { name: `Colab ${run}`, email: `colab-pros-${run}@cincel.example`, role: "Colaborador" },
      ])
      .returning({ id: schema.staff.id });
    [adminId, colabId] = people.map((p) => p.id);
    ids.staff.push(...people.map((p) => p.id));
  });

  afterAll(async () => {
    const rows = await db.select({ id: schema.projects.id }).from(schema.projects).where(inArray(schema.projects.managerId, ids.staff));
    const all = [...new Set([...ids.projects, ...rows.map((r) => r.id)])];
    if (all.length) {
      await db.delete(schema.historyEvents).where(inArray(schema.historyEvents.entityId, all));
      await db.delete(schema.tasks).where(inArray(schema.tasks.projectId, all));
      await db.delete(schema.projectStages).where(inArray(schema.projectStages.projectId, all));
      await db.delete(schema.projects).where(inArray(schema.projects.id, all));
    }
    if (ids.staff.length) await db.delete(schema.staff).where(inArray(schema.staff.id, ids.staff));
  });

  it("quick create: one prospect row, one history row, no Drive, etapa or task", async () => {
    afterCallbacks.length = 0;
    const result = await asViewer(admin(), () => actions.createProspectAction({ name: `Pros ${run} uno` }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const row = result.data;
    ids.projects.push(row.id);
    expect(row.stage).toBe("en_revision");
    expect(row.managerId).toBe(adminId);
    expect(row.lastActivityText).toBe("Prospecto creado");

    const [project] = await db.select().from(schema.projects).where(eq(schema.projects.id, row.id));
    expect(project.status).toBe("prospecto");
    expect(project.driveFolderId).toBeNull();
    expect(project.currentWorkflowId).toBeNull();
    expect(await db.select().from(schema.tasks).where(eq(schema.tasks.projectId, row.id))).toHaveLength(0);
    expect(await history(row.id)).toHaveLength(1);
    expect(afterCallbacks).toHaveLength(0);
    expect(drive.syncProjectFolders).not.toHaveBeenCalled();
  });

  it("names are unique among live prospects, case-insensitive", async () => {
    const result = await asViewer(admin(), () => actions.createProspectAction({ name: `PROS ${run} UNO` }));
    expect(result).toEqual({ ok: false, error: "NAME_TAKEN" });
  });

  it("update writes one history row per changed field", async () => {
    const [{ id }] = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.name, `Pros ${run} uno`));
    const before = (await history(id)).length;
    const result = await asViewer(admin(), () =>
      actions.updateProspectAction({
        id,
        patch: { stage: "seguimiento", estimatedValueMxn: 1500000, nextStepOn: "2020-01-01", nextStepNote: "Llamar" },
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.stage).toBe("seguimiento");
    expect(result.data.estimatedValueMxn).toBe(1500000);
    expect((await history(id)).length).toBe(before + 4);
    const bad = await asViewer(admin(), () => actions.updateProspectAction({ id, patch: { nextStepNote: "x".repeat(141) } }));
    expect(bad.ok).toBe(false);
  });

  it("loader: rows with latest activity, KPIs and weekly series in at most 2 statements", async () => {
    const second = await asViewer(admin(), () => actions.createProspectAction({ name: `Pros ${run} dos`, estimatedValueMxn: 500000 }));
    if (second.ok) ids.projects.push(second.data.id);
    const { result, count } = await countQueries(() => asViewer(admin(), () => getProspectosPage(filters)));
    expect(count).toBeLessThanOrEqual(2);
    expect(result.rows.map((r) => r.name).sort()).toEqual([`Pros ${run} dos`, `Pros ${run} uno`]);
    const uno = result.rows.find((r) => r.name === `Pros ${run} uno`)!;
    expect(uno.lastActivityText).toBeTruthy();
    expect(uno.stage).toBe("seguimiento");
    expect(result.kpis.potentialValueMxn).toBeGreaterThanOrEqual(2000000);
    expect(result.kpis.followUpsDue).toBeGreaterThanOrEqual(1);
    expect(result.kpis.weeklyValueMxn).toHaveLength(4);
    expect(result.kpis.weeklyValueMxn[3]).toBe(result.kpis.potentialValueMxn);

    const byStage = await asViewer(admin(), () => getProspectosPage({ ...filters, stage: "seguimiento" }));
    expect(byStage.rows.map((r) => r.name)).toEqual([`Pros ${run} uno`]);
    const byResponsable = await asViewer(admin(), () => getProspectosPage({ ...filters, responsable: colabId }));
    expect(byResponsable.rows).toEqual([]);
  });

  it("delete is soft, the undo restores it and history stays", async () => {
    const created = await asViewer(admin(), () => actions.createProspectAction({ name: `Pros ${run} borrar` }));
    if (!created.ok) throw new Error("create failed");
    const id = created.data.id;
    ids.projects.push(id);
    expect(await asViewer(admin(), () => actions.deleteProspectAction({ id }))).toEqual({ ok: true, data: { id } });
    const [gone] = await db.select().from(schema.projects).where(eq(schema.projects.id, id));
    expect(gone.deletedAt).not.toBeNull();
    const list = await asViewer(admin(), () => getProspectosPage(filters));
    expect(list.rows.some((r) => r.id === id)).toBe(false);
    expect(await asViewer(admin(), () => actions.deleteProspectAction({ id }))).toEqual({ ok: false, error: "NOT_FOUND" });

    expect(await asViewer(admin(), () => actions.restoreProspectAction({ id }))).toEqual({ ok: true, data: { id } });
    const [back] = await db.select().from(schema.projects).where(eq(schema.projects.id, id));
    expect(back.deletedAt).toBeNull();
    expect((await history(id)).filter((h) => h.field === "deleted")).toHaveLength(2);
  });

  it("promotion keeps the id and history, sets activo and schedules Drive", async () => {
    const [{ id }] = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.name, `Pros ${run} dos`));
    const before = (await history(id)).length;
    afterCallbacks.length = 0;
    const result = await asViewer(admin(), () => actions.promoteProspectAction({ id, startWorkflowId: null }));
    expect(result).toEqual({ ok: true, data: { id } });
    const [project] = await db.select().from(schema.projects).where(eq(schema.projects.id, id));
    expect(project.status).toBe("activo");
    expect(project.promotedAt).not.toBeNull();
    expect((await history(id)).length).toBeGreaterThan(before);
    expect(afterCallbacks).toHaveLength(1);
    await afterCallbacks[0]();
    expect(drive.syncProjectFolders).toHaveBeenCalledWith(id);
    const list = await asViewer(admin(), () => getProspectosPage(filters));
    expect(list.rows.some((r) => r.id === id)).toBe(false);
    expect(await asViewer(admin(), () => actions.promoteProspectAction({ id }))).toEqual({ ok: false, error: "NOT_FOUND" });
  });

  it("without canManageProspects the loader is empty and every action is FORBIDDEN", async () => {
    const [{ id }] = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.name, `Pros ${run} uno`));
    const page = await asViewer(colaborador(), () => getProspectosPage(filters));
    expect(page.rows).toEqual([]);
    expect(page.kpis.count).toBe(0);
    const denied = (r: { ok: boolean; error?: string }) => {
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/^FORBIDDEN/);
    };
    denied(await asViewer(colaborador(), () => actions.createProspectAction({ name: `Pros ${run} tres` })));
    denied(await asViewer(colaborador(), () => actions.updateProspectAction({ id, patch: { stage: "en_revision" } })));
    denied(await asViewer(colaborador(), () => actions.deleteProspectAction({ id })));
    denied(await asViewer(colaborador(), () => actions.restoreProspectAction({ id })));
    denied(await asViewer(colaborador(), () => actions.promoteProspectAction({ id })));
    const [still] = await db.select().from(schema.projects).where(eq(schema.projects.id, id));
    expect(still.status).toBe("prospecto");
    expect(still.deletedAt).toBeNull();
  });
});
