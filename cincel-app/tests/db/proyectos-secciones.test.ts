// @vitest-environment node
/**
 * Proyectos list sections, trend, row fields and status actions (#1206)
 * against a real Postgres. Runs only when TEST_DATABASE_URL points at a
 * migrated database. Every row it creates carries a per-run marker and is
 * deleted afterwards; counts are compared as differences against a baseline
 * read before the fixtures exist.
 *
 * - Counts per status in one statement; no prospect count without `canManageProspects`.
 * - Trend: average of the latest snapshot per active project at each month-end; change in points.
 * - Rows: cover URL, support team without the Responsable, open tasks; at most 8 statements.
 * - Terminados: completado (cancelado on request), cursor paging, closed date, final progress.
 * - setProjectStatusAction: transitions with history events, no access for a viewer without the capability.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;

// `lib/db/client` reads DATABASE_URL when it is first imported.
if (url) process.env.DATABASE_URL = url;

vi.mock("@/lib/auth/session", async (importOriginal) =>
  (await import("@/lib/query/test-utils")).mockSessionModule(await importOriginal()),
);
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/cache/screens/inicio", () => ({ revalidateInicioScreen: vi.fn() }));

const run = randomUUID().slice(0, 8);

describe.skipIf(!url)("Proyectos sections, trend and status actions (test DB)", async () => {
  const { and, asc, eq, inArray } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/db/client");
  const { asViewer } = await import("@/lib/query/test-utils");
  const { requireCapabilityUser } = await import("@/lib/auth/session");
  const { countQueries } = await import("../helpers/count-queries");
  const { loadPortfolioTrend, loadProyectosCounts, loadTerminados } = await import("@/lib/loaders/proyectos-v2");
  const { loadProyectosPage } = await import("@/lib/loaders/proyectos");
  const { setProjectStatusAction } = await import("@/lib/actions/projects-actions");

  const ids = { projects: [] as string[], staff: [] as string[] };
  let adminId = "";
  let colabId = "";
  let managerId = "";
  let activeId = "";
  let pausedId = "";
  let doneId = "";
  let cancelledId = "";
  let prospectId = "";

  const admin = () => ({ id: adminId, access: "Administrador" as const });
  const colaborador = () => ({ id: colabId, access: "Colaborador" as const });
  const user = (viewer: ReturnType<typeof admin> | ReturnType<typeof colaborador>) =>
    asViewer(viewer, () => requireCapabilityUser());

  async function status(id: string) {
    const [row] = await db.select().from(schema.projects).where(eq(schema.projects.id, id));
    return row;
  }
  async function events(id: string) {
    return db
      .select()
      .from(schema.historyEvents)
      .where(and(eq(schema.historyEvents.entity, "project"), eq(schema.historyEvents.entityId, id)))
      .orderBy(asc(schema.historyEvents.createdAt));
  }

  let baseline = { prospectos: 0, en_proceso: 0, terminados: 0, en_pausa: 0 };

  beforeAll(async () => {
    const people = await db
      .insert(schema.staff)
      .values([
        { name: `Admin ${run}`, email: `admin-${run}@cincel.example` },
        { name: `Colab ${run}`, email: `colab-${run}@cincel.example`, role: "Colaborador" },
        { name: `Responsable ${run}`, email: `resp-${run}@cincel.example` },
        { name: `Apoyo ${run}`, email: `apoyo-${run}@cincel.example` },
      ])
      .returning({ id: schema.staff.id });
    [adminId, colabId, managerId] = people.map((p) => p.id);
    ids.staff.push(...people.map((p) => p.id));
    const supportId = people[3].id;

    baseline = await loadProyectosCounts(await user(admin()));

    const rows = await db
      .insert(schema.projects)
      .values([
        { name: `Activo ${run}`, status: "activo", managerId, progress: 40, coverUpdatedAt: new Date("2026-05-01T00:00:00Z"), coverDriveFileId: "drive-file" },
        { name: `Pausado ${run}`, status: "pausado" },
        { name: `Hecho ${run}`, status: "completado", progress: 100, closedAt: new Date("2026-04-01T10:00:00Z") },
        { name: `Cancelado ${run}`, status: "cancelado", closedAt: new Date("2026-03-01T10:00:00Z") },
        { name: `Prospecto ${run}`, status: "prospecto" },
      ])
      .returning({ id: schema.projects.id });
    [activeId, pausedId, doneId, cancelledId, prospectId] = rows.map((r) => r.id);
    ids.projects.push(...rows.map((r) => r.id));
    await db.insert(schema.projectMembers).values([
      { projectId: activeId, staffId: managerId },
      { projectId: activeId, staffId: supportId },
    ]);
    await db.insert(schema.projectProgressSnapshots).values([
      { projectId: activeId, takenOn: "2026-01-15", progressPct: 10 },
      { projectId: activeId, takenOn: "2026-02-10", progressPct: 30 },
    ]);
  });

  afterAll(async () => {
    if (ids.projects.length) {
      await db.delete(schema.historyEvents).where(inArray(schema.historyEvents.entityId, ids.projects));
      await db.delete(schema.projects).where(inArray(schema.projects.id, ids.projects));
    }
    if (ids.staff.length) await db.delete(schema.staff).where(inArray(schema.staff.id, ids.staff));
  });

  it("counts every status in one statement and hides prospects without canManageProspects", async () => {
    const viewer = await user(admin());
    const { result, count } = await countQueries(() => loadProyectosCounts(viewer));
    expect(count).toBe(1);
    expect(result.prospectos - baseline.prospectos).toBe(1);
    expect(result.en_proceso - baseline.en_proceso).toBe(1);
    expect(result.en_pausa - baseline.en_pausa).toBe(1);
    expect(result.terminados - baseline.terminados).toBe(1);
    expect(result.total).toBe(result.en_proceso + result.en_pausa + result.terminados);

    const colab = await user(colaborador());
    expect((await loadProyectosCounts(colab)).prospectos).toBe(0);
  });

  it("the trend averages the latest snapshot per active project at each month-end", async () => {
    const viewer = await user(admin());
    const { result, count } = await countQueries(() => loadPortfolioTrend(viewer, new Date("2026-03-20T12:00:00Z")));
    expect(count).toBe(1);
    expect(result.unit).toBe("pct");
    expect(result.points.length).toBeLessThanOrEqual(6);
    expect(result.to).toBe("2026-03-20");
    const last = result.points[result.points.length - 1];
    const previous = result.points[result.points.length - 2];
    expect(last.on).toBe("2026-03-20");
    expect(result.total).toBe(last.value);
    expect(result.changePct).toBe(Math.round((last.value - previous.value) * 10) / 10);
  });

  it("list rows carry the cover URL, the support team without the Responsable and the open tasks, in at most 8 statements", async () => {
    const viewer = await user(admin());
    const { result, count } = await countQueries(() => loadProyectosPage(viewer));
    expect(count).toBeLessThanOrEqual(8);
    const row = result.projects.find((p) => p.id === activeId)!;
    expect(row.coverUrl).toBe(`/api/proyectos/${activeId}/cover?w=128&v=${new Date("2026-05-01T00:00:00Z").getTime()}`);
    expect(row.supportTeam?.count).toBe(1);
    expect(row.supportTeam?.members.map((m) => m.id)).not.toContain(managerId);
    expect(row.openTasks).toBe(0);
    expect(result.projects.find((p) => p.id === pausedId)?.coverUrl).toBeNull();
  });

  it("Terminados lists completado, cancelado on request, with the closed date and the final progress", async () => {
    const viewer = await user(admin());
    const plain = await loadTerminados(viewer, { q: run, responsable: null, incluirCancelados: false });
    expect(plain.rows.map((r) => r.id)).toEqual([doneId]);
    expect(plain.rows[0].finalProgress).toBe(100);
    expect(plain.rows[0].closedAt).toBe("2026-04-01T10:00:00.000Z");
    const withCancelled = await loadTerminados(viewer, { q: run, responsable: null, incluirCancelados: true });
    expect(withCancelled.rows.map((r) => r.id)).toEqual([doneId, cancelledId]);
    expect(withCancelled.nextCursor).toBeNull();
  });

  it("Terminados pages by cursor, 50 at a time", async () => {
    const extra = await db
      .insert(schema.projects)
      .values(
        Array.from({ length: 52 }, (_, i) => ({
          name: `Masivo ${run} ${i}`,
          status: "completado" as const,
          closedAt: new Date(Date.UTC(2025, 0, 1, 0, i)),
        })),
      )
      .returning({ id: schema.projects.id });
    ids.projects.push(...extra.map((r) => r.id));
    const viewer = await user(admin());
    const first = await loadTerminados(viewer, { q: `Masivo ${run}`, responsable: null, incluirCancelados: false });
    expect(first.rows).toHaveLength(50);
    expect(first.nextCursor).not.toBeNull();
    const second = await loadTerminados(viewer, {
      q: `Masivo ${run}`,
      responsable: null,
      incluirCancelados: false,
      cursor: first.nextCursor,
    });
    expect(second.rows).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...first.rows, ...second.rows].map((r) => r.id)).size).toBe(52);
  });

  it("pausar, reanudar, terminar and reabrir change the status and write history events", async () => {
    const act = (id: string, change: "pausar" | "reanudar" | "terminar" | "reabrir") =>
      asViewer(admin(), () => setProjectStatusAction({ id, change }));

    expect(await act(activeId, "pausar")).toEqual({ ok: true, data: { id: activeId, status: "pausado" } });
    expect((await status(activeId)).status).toBe("pausado");
    expect(await act(activeId, "reanudar")).toMatchObject({ ok: true });
    expect((await status(activeId)).status).toBe("activo");

    expect(await act(activeId, "terminar")).toMatchObject({ ok: true, data: { status: "completado" } });
    const closed = await status(activeId);
    expect(closed.status).toBe("completado");
    expect(closed.closedAt).not.toBeNull();

    expect(await act(activeId, "reabrir")).toMatchObject({ ok: true, data: { status: "activo" } });
    const reopened = await status(activeId);
    expect(reopened.status).toBe("activo");
    expect(reopened.closedAt).toBeNull();

    const log = await events(activeId);
    const statusEvents = log.filter((e) => e.field === "status").map((e) => `${e.beforeValue}>${e.afterValue}`);
    expect(statusEvents).toEqual(["activo>pausado", "pausado>activo", "activo>completado", "completado>activo"]);
    expect(log.filter((e) => e.field === "closedAt")).toHaveLength(2);
    expect(log.every((e) => e.actorId === adminId)).toBe(true);
  });

  it("refuses a change that does not fit the status, an unknown project and bad input", async () => {
    const act = (id: string, change: string) =>
      asViewer(admin(), () => setProjectStatusAction({ id, change: change as "pausar" }));
    expect(await act(pausedId, "pausar")).toMatchObject({ ok: false, error: expect.stringContaining("INVALID") });
    expect(await act(doneId, "reanudar")).toMatchObject({ ok: false });
    expect(await act(randomUUID(), "pausar")).toMatchObject({ ok: false, error: expect.stringContaining("NOT_FOUND") });
    expect(await act("no-uuid", "pausar")).toMatchObject({ ok: false });
    expect(await act(pausedId, "borrar")).toMatchObject({ ok: false });
    expect((await status(pausedId)).status).toBe("pausado");
  });

  it("a viewer without canArchiveProject cannot change the status", async () => {
    const result = await asViewer(colaborador(), () => setProjectStatusAction({ id: pausedId, change: "reanudar" }));
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("FORBIDDEN") });
    expect((await status(pausedId)).status).toBe("pausado");
    expect(await events(pausedId)).toHaveLength(0);
  });

  it("keeps the prospect out of the status actions", async () => {
    const result = await asViewer(admin(), () => setProjectStatusAction({ id: prospectId, change: "terminar" }));
    expect(result).toMatchObject({ ok: false });
    expect((await status(prospectId)).status).toBe("prospecto");
  });
});
