// @vitest-environment node
/**
 * `createProjectV2Action` (#1216) against a real Postgres. Runs only when
 * TEST_DATABASE_URL points at a migrated database. Every row carries a
 * per-run marker and is deleted afterwards.
 *
 * - One transaction: the project, its members, the new client, the started
 *   etapa and the history; a failure rolls everything back.
 * - #1165: an etapa that the chosen flow does not have is VALIDATION.
 * - A viewer without access gets FORBIDDEN and nothing is written.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/auth/session", async (importOriginal) =>
  (await import("@/lib/query/test-utils")).mockSessionModule(await importOriginal()),
);

const run = randomUUID().slice(0, 8);

describe.skipIf(!url)("createProjectV2Action (test DB)", async () => {
  const { and, eq, inArray } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/db/client");
  const { asViewer } = await import("@/lib/query/test-utils");
  const { EMPTY_NEW_PROJECT_DRAFT } = await import("@/lib/types/proyectos-v2");
  const { createProjectV2Action } = await import("@/lib/actions/projects-actions");

  const ids = {
    projects: [] as string[],
    staff: [] as string[],
    contacts: [] as string[],
    flows: [] as string[],
    workflows: [] as string[],
  };
  let viewerId = "";
  let otherId = "";
  let flowId = "";
  let inFlow = "";
  let outOfFlow = "";

  const admin = (): { id: string; access: "Administrador" | "Colaborador" } => ({ id: viewerId, access: "Administrador" });
  const draft = (patch: Partial<typeof EMPTY_NEW_PROJECT_DRAFT>) => ({
    ...EMPTY_NEW_PROJECT_DRAFT,
    name: `Nuevo ${run} ${randomUUID().slice(0, 4)}`,
    ...patch,
  });
  async function create(viewer: ReturnType<typeof admin>, d: ReturnType<typeof draft>) {
    const result = await asViewer(viewer, () => createProjectV2Action(d));
    if (result.ok) ids.projects.push(result.data.id);
    return result;
  }

  beforeAll(async () => {
    const people = await db
      .insert(schema.staff)
      .values([
        { name: `Admin ${run}`, email: `admin-${run}@cincel.example` },
        { name: `Equipo ${run}`, email: `equipo-${run}@cincel.example` },
      ])
      .returning({ id: schema.staff.id });
    viewerId = people[0].id;
    otherId = people[1].id;
    ids.staff.push(viewerId, otherId);

    const wfs = await db
      .insert(schema.workflows)
      .values([
        { key: `a-${run}`, name: `Dentro ${run}` },
        { key: `b-${run}`, name: `Fuera ${run}` },
      ])
      .returning({ id: schema.workflows.id });
    inFlow = wfs[0].id;
    outOfFlow = wfs[1].id;
    ids.workflows.push(inFlow, outOfFlow);

    const [flow] = await db
      .insert(schema.flows)
      .values({ key: `f-${run}`, name: `Flujo ${run}`, isDefault: false })
      .returning({ id: schema.flows.id });
    flowId = flow.id;
    ids.flows.push(flowId);
    await db.insert(schema.flowTramos).values({ flowId, workflowId: inFlow, sortOrder: 0 });
  });

  afterAll(async () => {
    if (ids.projects.length) {
      await db.delete(schema.historyEvents).where(inArray(schema.historyEvents.entityId, ids.projects));
      await db.delete(schema.tasks).where(inArray(schema.tasks.projectId, ids.projects));
      await db.delete(schema.projects).where(inArray(schema.projects.id, ids.projects));
    }
    if (ids.contacts.length) await db.delete(schema.contacts).where(inArray(schema.contacts.id, ids.contacts));
    if (ids.flows.length) {
      await db.delete(schema.flowTramos).where(inArray(schema.flowTramos.flowId, ids.flows));
      await db.delete(schema.flows).where(inArray(schema.flows.id, ids.flows));
    }
    if (ids.workflows.length) await db.delete(schema.workflows).where(inArray(schema.workflows.id, ids.workflows));
    if (ids.staff.length) await db.delete(schema.staff).where(inArray(schema.staff.id, ids.staff));
  });

  it("creates the project with every field, its members, a new client and the history in one go", async () => {
    const d = draft({
      projectKind: "residencial",
      projectType: "Casa",
      surfaceM2: 120,
      scope: "diseno",
      description: "Casa de campo",
      addressCity: "Valle",
      startDate: "2026-12-01",
      endDate: "2027-02-01",
      flowId,
      managerId: viewerId,
      supportIds: [otherId],
      newClientName: `Cliente ${run}`,
      originStaffId: otherId,
    });
    const result = await create(admin(), d);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const [row] = await db.select().from(schema.projects).where(eq(schema.projects.id, result.data.id));
    expect(row).toMatchObject({
      status: "activo",
      projectKind: "residencial",
      scope: "diseno",
      description: "Casa de campo",
      addressCity: "Valle",
      flowId,
      managerId: viewerId,
      originStaffId: otherId,
    });
    expect(Number(row.surfaceM2)).toBe(120);
    expect(row.clientId).toBeTruthy();
    if (row.clientId) ids.contacts.push(row.clientId);

    const members = await db.select().from(schema.projectMembers).where(eq(schema.projectMembers.projectId, row.id));
    expect(members.map((m) => m.staffId).sort()).toEqual([viewerId, otherId].sort());

    const history = await db.select().from(schema.historyEvents).where(eq(schema.historyEvents.entityId, row.id));
    expect(history.map((h) => h.field)).toEqual(expect.arrayContaining(["created", "members", "client"]));
  });

  it("starts the chosen etapa of the flow (#1165) and rejects one the flow does not have", async () => {
    const good = await create(admin(), draft({ flowId, initialWorkflowId: inFlow }));
    expect(good.ok).toBe(true);
    if (good.ok) {
      const stages = await db.select().from(schema.projectStages).where(eq(schema.projectStages.projectId, good.data.id));
      expect(stages.map((s) => s.workflowId)).toEqual([inFlow]);
    }

    const name = `Rechazado ${run}`;
    const bad = await create(admin(), draft({ name, flowId, initialWorkflowId: outOfFlow }));
    expect(bad).toMatchObject({ ok: false });
    expect(!bad.ok && bad.error.startsWith("VALIDATION")).toBe(true);
    const leftover = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.name, name));
    expect(leftover).toHaveLength(0);
  });

  it("rolls the whole project back when a part fails", async () => {
    const name = `Rollback ${run}`;
    const result = await create(admin(), draft({ name, managerId: randomUUID() }));
    expect(result.ok).toBe(false);
    const leftover = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.name, name));
    expect(leftover).toHaveLength(0);
  });

  it("answers NAME_TAKEN for a live project with the same name", async () => {
    const first = await create(admin(), draft({ name: `Repetido ${run}` }));
    expect(first.ok).toBe(true);
    const second = await create(admin(), draft({ name: `repetido ${run}` }));
    expect(second).toEqual({ ok: false, error: "NAME_TAKEN" });
  });

  it("a viewer without access gets FORBIDDEN and nothing is written", async () => {
    const name = `Sin permiso ${run}`;
    const viewer = { id: otherId, access: "Colaborador" as const };
    const result = await create(viewer, draft({ name }));
    expect(result.ok).toBe(false);
    const rows = await db
      .select({ id: schema.projects.id })
      .from(schema.projects)
      .where(and(eq(schema.projects.name, name)));
    expect(rows).toHaveLength(0);
  });

  it("a collaborator cannot send admin-only fields", async () => {
    const viewer = { id: otherId, access: "Colaborador" as const };
    const result = await create(viewer, draft({ newClientName: `Cliente x ${run}` }));
    expect(result.ok).toBe(false);
  });
});
