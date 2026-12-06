// @vitest-environment node
/**
 * Clientes list data (#1269) against a real Postgres. Runs only when
 * TEST_DATABASE_URL points at a migrated database. Every row carries a
 * per-run marker and is deleted afterwards.
 *
 * - `loadClientes` runs at most 3 statements (`countQueries`).
 * - Archived clients never appear in the list; they count in `archivados`.
 * - Estado (D3), project count, latest project, "Relación desde", filters,
 *   sorts and the cursor.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

vi.mock("@/lib/auth/session", async (importOriginal) =>
  (await import("@/lib/query/test-utils")).mockSessionModule(await importOriginal()),
);

const run = randomUUID().slice(0, 8);

describe.skipIf(!url)("Clientes list data (test DB)", async () => {
  const { inArray } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/db/client");
  const { asViewer } = await import("@/lib/query/test-utils");
  const { requireCapabilityUser } = await import("@/lib/auth/session");
  const { countQueries } = await import("../helpers/count-queries");
  const { loadClientes } = await import("@/lib/loaders/clientes-v2");
  const { getClientesPage } = await import("@/lib/actions/page-data/clientes-v2-actions");

  const ids = { contacts: [] as string[], projects: [] as string[], staff: [] as string[] };
  let viewerId = "";
  const byName: Record<string, string> = {};

  const base = { q: run, estado: null, tipo: null, giro: null, orderBy: "name", orderDir: "asc" } as const;
  const names = (rows: { name: string }[]) => rows.map((r) => r.name.replace(` ${run}`, ""));
  const user = () => asViewer({ id: viewerId, access: "Administrador" as const }, () => requireCapabilityUser());

  beforeAll(async () => {
    const [s] = await db
      .insert(schema.staff)
      .values({ name: `Visor ${run}`, email: `visor-${run}@cincel.example` })
      .returning({ id: schema.staff.id });
    viewerId = s.id;
    ids.staff.push(s.id);

    const contact = async (name: string, extra: Partial<typeof schema.contacts.$inferInsert> = {}) => {
      const [c] = await db
        .insert(schema.contacts)
        .values({ type: "cliente", name: `${name} ${run}`, ...extra })
        .returning({ id: schema.contacts.id });
      byName[name] = c.id;
      ids.contacts.push(c.id);
    };
    await contact("Alfa", { industry: "Educación", legalName: `Alfa SA ${run}` });
    await contact("Beta", { kind: "particular", industry: "Comercial" });
    await contact("Gama");
    await contact("Delta");
    await contact("Archivado", { archivedAt: new Date(), industry: "Educación" });

    const project = async (client: string, name: string, extra: Partial<typeof schema.projects.$inferInsert>) => {
      const [p] = await db
        .insert(schema.projects)
        .values({ name: `${name} ${run}`, clientId: byName[client], ...extra })
        .returning({ id: schema.projects.id });
      ids.projects.push(p.id);
      byName[name] = p.id;
    };
    // Alfa: latest project en curso, another earlier one terminada.
    await project("Alfa", "Alfa 1", { status: "completado", startDate: "2023-01-10" });
    await project("Alfa", "Alfa 2", { status: "activo", startDate: "2024-05-01" });
    // Beta: a finished project only.
    await project("Beta", "Beta 1", { status: "completado", startDate: "2022-02-01" });
    // Gama: paused.
    await project("Gama", "Gama 1", { status: "pausado", startDate: "2025-01-01" });
    // Delta: latest finished, an older one en curso -> activo.
    await project("Delta", "Delta 1", { status: "activo", startDate: "2020-01-01" });
    await project("Delta", "Delta 2", { status: "completado", startDate: "2021-01-01" });
    // A prospect never counts as a client project.
    await project("Gama", "Prospecto", { status: "prospecto", prospectStage: "propuesta_enviada" });
    await project("Archivado", "Arch 1", { status: "activo" });
  });

  afterAll(async () => {
    if (ids.projects.length) await db.delete(schema.projects).where(inArray(schema.projects.id, ids.projects));
    if (ids.contacts.length) await db.delete(schema.contacts).where(inArray(schema.contacts.id, ids.contacts));
    if (ids.staff.length) await db.delete(schema.staff).where(inArray(schema.staff.id, ids.staff));
  });

  it("runs at most 3 statements", async () => {
    const u = await user();
    const { count } = await countQueries(() => loadClientes(u, base));
    expect(count).toBeLessThanOrEqual(3);
  });

  it("lists active clients, never archived ones, with estado, projects and relación desde", async () => {
    const data = await loadClientes(await user(), base);
    expect(names(data.rows)).toEqual(["Alfa", "Beta", "Delta", "Gama"]);
    const row = (n: string) => data.rows.find((r) => r.name === `${n} ${run}`)!;
    expect(row("Alfa")).toMatchObject({
      estado: "en_curso",
      projectCount: 2,
      relationSince: "2023-01-10",
      legalName: `Alfa SA ${run}`,
      lastProject: { id: byName["Alfa 2"], name: `Alfa 2 ${run}` },
    });
    expect(row("Beta").estado).toBe("terminado");
    expect(row("Gama")).toMatchObject({ estado: "en_pausa", projectCount: 1 });
    expect(row("Delta").estado).toBe("activo");
    expect(data.counts.archivados).toBeGreaterThanOrEqual(1);
    expect(data.giros).toEqual(expect.arrayContaining(["Educación", "Comercial"]));
  });

  it("uses the contact's creation date without projects", async () => {
    const [c] = await db
      .insert(schema.contacts)
      .values({ type: "cliente", name: `Nuevo ${run}` })
      .returning({ id: schema.contacts.id });
    ids.contacts.push(c.id);
    const data = await loadClientes(await user(), { ...base, q: `Nuevo ${run}` });
    expect(data.rows[0]).toMatchObject({ estado: "activo", projectCount: 0, lastProject: null, coverUrl: null });
    expect(data.rows[0].relationSince).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("filters by estado, tipo, giro and text", async () => {
    const u = await user();
    expect(names((await loadClientes(u, { ...base, estado: "en_pausa" })).rows)).toEqual(["Gama"]);
    expect(names((await loadClientes(u, { ...base, tipo: "particular" })).rows)).toEqual(["Beta"]);
    expect(names((await loadClientes(u, { ...base, giro: "educación" })).rows)).toEqual(["Alfa"]);
    expect(names((await loadClientes(u, { ...base, q: `alfa sa ${run}` })).rows)).toEqual(["Alfa"]);
  });

  it("sorts by projects and by relación desde", async () => {
    const u = await user();
    const byProjects = await loadClientes(u, { ...base, orderBy: "projects", orderDir: "desc" });
    expect(names(byProjects.rows)[0]).toMatch(/^(Alfa|Delta)$/);
    const bySince = await loadClientes(u, { ...base, orderBy: "since", orderDir: "asc" });
    expect(names(bySince.rows)[0]).toBe("Beta");
  });

  it("pages with a cursor and counts the potenciales and en propuesta", async () => {
    const data = await getClientesPage({ ...base, q: "" });
    expect(data.rows.length).toBeLessThanOrEqual(50);
    expect(data.kpis.potenciales).toBeGreaterThanOrEqual(1);
    expect(data.kpis.enPropuesta).toBeGreaterThanOrEqual(1);
    expect(data.kpis.total).toBe(data.counts.activos);
  });
});
