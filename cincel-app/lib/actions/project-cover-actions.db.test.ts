// @vitest-environment node
/**
 * setProjectCoverAction against a real Postgres (#1207): the cover and its
 * `cover_updated_at` change together with a history event, a person without
 * the capability or a file outside the project's folders writes nothing.
 * Runs only when TEST_DATABASE_URL points at a migrated database. Drive is
 * mocked: no Google call is made.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const session = vi.hoisted(() => ({ access: "Administrador" as string }));
const insideProject = vi.hoisted(() => vi.fn(async (_projectId: string, _fileId: string) => true));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/lib/google/project-folders-app", () => ({
  retryProjectFolders: vi.fn(),
  syncProjectFolderName: vi.fn(),
  syncProjectFolders: vi.fn(),
}));
vi.mock("@/lib/proyectos-v2/cover-app", () => ({ isFileInProjectFolders: insideProject }));
vi.mock("@/lib/auth/session", () => ({
  requireCapabilityUser: vi.fn(async () => ({
    member: {
      id: "00000000-0000-4000-8000-000000000001",
      name: "Persona",
      role: session.access,
      area: "",
      capacity: 0,
      availability: "",
      active: true,
      institutionalEmail: "",
      phone: "",
    },
    email: "persona@cincel.example",
    access: session.access,
  })),
}));

describe.skipIf(!url)("setProjectCoverAction (test DB)", async () => {
  const { and, eq, inArray } = await import("drizzle-orm");
  const { db } = await import("@/lib/db/client");
  const { historyEvents, projects } = await import("@/lib/db/schema");
  const { setProjectCoverAction } = await import("@/lib/actions/projects-actions");

  const created: string[] = [];
  const run = Date.now();

  async function newProject(): Promise<string> {
    const [p] = await db.insert(projects).values({ name: `Portada ${run} ${created.length}` }).returning({ id: projects.id });
    created.push(p.id);
    return p.id;
  }

  async function row(id: string) {
    const [p] = await db
      .select({ cover: projects.coverDriveFileId, at: projects.coverUpdatedAt })
      .from(projects)
      .where(eq(projects.id, id));
    return p;
  }

  beforeEach(() => {
    session.access = "Administrador";
    insideProject.mockReset();
    insideProject.mockResolvedValue(true);
  });

  afterAll(async () => {
    if (created.length === 0) return;
    await db.delete(historyEvents).where(and(eq(historyEvents.entity, "project"), inArray(historyEvents.entityId, created)));
    await db.delete(projects).where(inArray(projects.id, created));
  });

  it("sets the cover, bumps cover_updated_at and records a history event", async () => {
    const id = await newProject();
    expect(await setProjectCoverAction({ id, driveFileId: "file-1" })).toEqual({ ok: true, data: { id } });
    const after = await row(id);
    expect(after.cover).toBe("file-1");
    expect(after.at).toBeInstanceOf(Date);
    const events = await db
      .select({ field: historyEvents.field, after: historyEvents.afterValue })
      .from(historyEvents)
      .where(and(eq(historyEvents.entity, "project"), eq(historyEvents.entityId, id)));
    expect(events).toEqual([{ field: "coverDriveFileId", after: "file-1" }]);
  });

  it("removes the cover with null", async () => {
    const id = await newProject();
    await setProjectCoverAction({ id, driveFileId: "file-1" });
    expect(await setProjectCoverAction({ id, driveFileId: null })).toEqual({ ok: true, data: { id } });
    expect((await row(id)).cover).toBeNull();
    expect(insideProject).toHaveBeenCalledTimes(1);
  });

  it("refuses a file outside the project's folders", async () => {
    const id = await newProject();
    insideProject.mockResolvedValue(false);
    const result = await setProjectCoverAction({ id, driveFileId: "foreign" });
    expect(result).toMatchObject({ ok: false });
    expect((await row(id)).cover).toBeNull();
  });

  it("refuses a person without access to edit the project, and an unknown project", async () => {
    const id = await newProject();
    session.access = "Colaborador";
    expect(await setProjectCoverAction({ id, driveFileId: "file-1" })).toMatchObject({ ok: false });
    expect((await row(id)).cover).toBeNull();
    session.access = "Administrador";
    expect(
      await setProjectCoverAction({ id: "00000000-0000-4000-8000-0000000000ff", driveFileId: "file-1" }),
    ).toMatchObject({ ok: false });
  });

  it("rejects an invalid input", async () => {
    expect(await setProjectCoverAction({ id: "nope", driveFileId: "" })).toMatchObject({ ok: false });
  });
});
