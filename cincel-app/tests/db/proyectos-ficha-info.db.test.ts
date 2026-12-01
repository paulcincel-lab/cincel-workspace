// @vitest-environment node
/**
 * `updateProjectInfoAction` (#1215) against a real Postgres. Runs only when
 * TEST_DATABASE_URL points at a migrated database. Rows carry a per-run marker
 * and are deleted afterwards.
 *
 * - One history row per changed field; unchanged fields write none.
 * - Invalid input answers INVALID and changes nothing.
 * - A viewer without `canEditProjectGeneral` gets FORBIDDEN; an unknown or
 *   deleted project is NOT_FOUND.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

vi.mock("@/lib/auth/session", async (importOriginal) =>
  (await import("@/lib/query/test-utils")).mockSessionModule(await importOriginal()),
);
vi.mock("next/server", () => ({ after: () => undefined }));
vi.mock("@/lib/google/project-folders-app", () => ({
  syncProjectFolders: vi.fn(async () => null),
  syncProjectFolderName: vi.fn(async () => null),
  retryProjectFolders: vi.fn(async () => null),
}));

const run = randomUUID().slice(0, 8);

describe.skipIf(!url)("Ficha info update (test DB)", async () => {
  const { and, eq, inArray } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/db/client");
  const { asViewer } = await import("@/lib/query/test-utils");
  const { updateProjectInfoAction } = await import("@/lib/actions/projects-actions");

  let adminId = "";
  let viewerId = "";
  let projectId = "";
  const admin = () => ({ id: adminId, access: "Administrador" as const });
  const viewer = () => ({ id: viewerId, access: "Colaborador" as const });

  const history = async () =>
    db
      .select()
      .from(schema.historyEvents)
      .where(and(eq(schema.historyEvents.entity, "project"), eq(schema.historyEvents.entityId, projectId)));

  beforeAll(async () => {
    const people = await db
      .insert(schema.staff)
      .values([
        { name: `Admin ${run}`, email: `admin-info-${run}@cincel.example` },
        { name: `Viewer ${run}`, email: `viewer-info-${run}@cincel.example`, role: "Colaborador" },
      ])
      .returning({ id: schema.staff.id });
    [adminId, viewerId] = people.map((p) => p.id);
    const [project] = await db
      .insert(schema.projects)
      .values({ name: `Info ${run}`, status: "activo", managerId: adminId })
      .returning({ id: schema.projects.id });
    projectId = project.id;
  });

  afterAll(async () => {
    if (projectId) {
      await db.delete(schema.historyEvents).where(eq(schema.historyEvents.entityId, projectId));
      await db.delete(schema.projects).where(eq(schema.projects.id, projectId));
    }
    await db.delete(schema.staff).where(inArray(schema.staff.id, [adminId, viewerId].filter(Boolean)));
  });

  it("saves the fields and writes one history row per changed field", async () => {
    const result = await asViewer(admin(), () =>
      updateProjectInfoAction({
        id: projectId,
        patch: { projectKind: "comercial", surfaceM2: 240.5, scope: "diseno_construccion", description: "Local", startDate: "2026-03-01", endDate: "2026-09-01" },
      }),
    );
    expect(result).toEqual({ ok: true, data: { id: projectId } });
    const [row] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
    expect(row.projectKind).toBe("comercial");
    expect(Number(row.surfaceM2)).toBe(240.5);
    expect(row.scope).toBe("diseno_construccion");
    expect(row.endDate).toBe("2026-09-01");
    const fields = (await history()).map((e) => e.field).sort();
    expect(fields).toEqual(["description", "endDate", "projectKind", "scope", "startDate", "surfaceM2"]);
  });

  it("writes no history for an unchanged field", async () => {
    const before = (await history()).length;
    const result = await asViewer(admin(), () =>
      updateProjectInfoAction({ id: projectId, patch: { projectKind: "comercial", description: "Local nuevo" } }),
    );
    expect(result.ok).toBe(true);
    const events = await history();
    expect(events.length).toBe(before + 1);
    expect(events.find((e) => e.afterValue === "Local nuevo")?.field).toBe("description");
  });

  it("clears a field with null", async () => {
    await asViewer(admin(), () => updateProjectInfoAction({ id: projectId, patch: { surfaceM2: null, description: "" } }));
    const [row] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
    expect(row.surfaceM2).toBeNull();
    expect(row.description).toBeNull();
  });

  it("rejects invalid input without changing anything", async () => {
    const before = (await history()).length;
    const bad = await asViewer(admin(), () => updateProjectInfoAction({ id: projectId, patch: { surfaceM2: -1 } }));
    expect(bad).toEqual({ ok: false, error: "INVALID: surfaceM2" });
    const dates = await asViewer(admin(), () =>
      updateProjectInfoAction({ id: projectId, patch: { startDate: "2026-12-01" } }),
    );
    expect(dates).toEqual({ ok: false, error: "INVALID: endDate" });
    expect((await history()).length).toBe(before);
  });

  it("answers FORBIDDEN to a viewer who cannot edit and NOT_FOUND for an unknown project", async () => {
    const forbidden = await asViewer(viewer(), () => updateProjectInfoAction({ id: projectId, patch: { description: "x" } }));
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) expect(forbidden.error).toMatch(/^FORBIDDEN/);
    const missing = await asViewer(admin(), () =>
      updateProjectInfoAction({ id: randomUUID(), patch: { description: "x" } }),
    );
    expect(missing).toEqual({ ok: false, error: "NOT_FOUND: project" });
  });
});
