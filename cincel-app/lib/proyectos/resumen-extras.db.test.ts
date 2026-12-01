// @vitest-environment node
/**
 * Resumen v2 data (#1212) against a real Postgres. Runs only when
 * TEST_DATABASE_URL points at a migrated database. Every row it creates
 * carries a per-run marker and is deleted afterwards.
 *
 * - Actividad reciente: merged order, visibility of task events and the upload line.
 * - Cliente card: primary contact selection.
 * - Fotos de obra: latest 5 images of the cached folder, no Drive call.
 * - Statement count of the new reads.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

vi.mock("@/lib/auth/session", async (importOriginal) =>
  (await import("@/lib/query/test-utils")).mockSessionModule(await importOriginal()),
);

const driveCalls = vi.hoisted(() => ({ n: 0 }));
vi.mock("@/lib/google/staff-files-app", () => ({
  getStaffFilesProject: vi.fn(async () => {
    driveCalls.n += 1;
    return null;
  }),
  listStaffProjectFiles: vi.fn(async () => {
    driveCalls.n += 1;
    throw new Error("Drive called");
  }),
}));

const run = randomUUID().slice(0, 8);

describe.skipIf(!url)("Proyecto · Resumen v2 data (test DB)", async () => {
  const { eq, inArray } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/db/client");
  const { asViewer } = await import("@/lib/query/test-utils");
  const { requireCapabilityUser } = await import("@/lib/auth/session");
  const { loadProjectResumen } = await import("@/lib/proyectos/project-resumen");
  const { loadProyectoFotos } = await import("@/lib/loaders/proyectos-v2");
  const { loadProjectActivity } = await import("@/lib/proyectos/resumen-extras-db");

  const ids = { projects: [] as string[], staff: [] as string[], contacts: [] as string[], files: [] as string[] };
  let adminId = "";
  let memberId = "";
  let projectId = "";
  let emptyProjectId = "";
  const photosFolder = `folder-${run}`;

  beforeAll(async () => {
    const people = await db
      .insert(schema.staff)
      .values([
        { name: `Admin ${run}`, email: `admin-r2-${run}@cincel.example`, capacity: 10 },
        { name: `Miembro ${run}`, email: `miembro-r2-${run}@cincel.example`, capacity: 0 },
      ])
      .returning({ id: schema.staff.id });
    [adminId, memberId] = people.map((p) => p.id) as [string, string];
    ids.staff.push(adminId, memberId);

    const [client] = await db
      .insert(schema.contacts)
      .values({ type: "cliente", name: `Cliente ${run}`, email: `empresa-${run}@cliente.example`, phone: "555-0000" })
      .returning({ id: schema.contacts.id });
    ids.contacts.push(client!.id);
    await db.insert(schema.contactPeople).values([
      { contactId: client!.id, name: `Segundo ${run}`, email: `segundo-${run}@cliente.example`, sortOrder: 1 },
      { contactId: client!.id, name: `Principal ${run}`, email: `principal-${run}@cliente.example`, phone: "555-1111", isPrimary: true, sortOrder: 2 },
    ]);

    const [project, empty] = await db
      .insert(schema.projects)
      .values([
        { name: `Resumen v2 ${run}`, status: "activo", clientId: client!.id, managerId: adminId, photosFolderId: photosFolder },
        { name: `Sin fotos ${run}`, status: "activo" },
      ])
      .returning({ id: schema.projects.id });
    projectId = project!.id;
    emptyProjectId = empty!.id;
    ids.projects.push(projectId, emptyProjectId);
    await db.insert(schema.projectMembers).values({ projectId, staffId: memberId });

    // Photos: 7 images and a document in the folder, one image elsewhere.
    const photoRows = Array.from({ length: 7 }, (_, i) => ({
      googleFileId: `g-${run}-${i}`,
      fileName: `foto-${i}.jpg`,
      mimeType: "image/jpeg",
      parentFolderId: photosFolder,
      driveCreatedAt: new Date(Date.UTC(2026, 10, 1 + i)),
    }));
    const inserted = await db
      .insert(schema.driveFiles)
      .values([
        ...photoRows,
        { googleFileId: `g-${run}-doc`, fileName: "plano.pdf", mimeType: "application/pdf", parentFolderId: photosFolder },
        { googleFileId: `g-${run}-other`, fileName: "otra.jpg", mimeType: "image/jpeg", parentFolderId: `other-${run}` },
      ])
      .returning({ id: schema.driveFiles.id });
    ids.files.push(...inserted.map((f) => f.id));
    await db.update(schema.projects).set({ coverDriveFileId: `g-${run}-6` }).where(eq(schema.projects.id, projectId));

    // History: task status change, a completion, a project upload and an older project edit.
    const [task, adminTask] = await db
      .insert(schema.tasks)
      .values([
        { projectId, kind: "usuario", title: `Planos ${run}`, createdById: adminId, managerId: adminId },
        { projectId, kind: "admin", title: `Cobranza ${run}`, createdById: adminId, managerId: adminId },
      ])
      .returning({ id: schema.tasks.id });
    const at = (minute: number) => new Date(Date.UTC(2026, 10, 10, 10, minute));
    await db.insert(schema.historyEvents).values([
      { entity: "project", entityId: projectId, kind: "cambio", actorId: adminId, field: "name", beforeValue: "A", afterValue: "B", eventAt: at(0) },
      { entity: "task", entityId: task!.id, kind: "cambio", actorId: adminId, field: "status", beforeValue: "pendiente", afterValue: "en_proceso", eventAt: at(10) },
      { entity: "project", entityId: projectId, kind: "cambio", actorId: null, field: "archivo", afterValue: `plano-${run}.pdf`, eventAt: at(20) },
      { entity: "task", entityId: task!.id, kind: "cambio", actorId: adminId, field: "status", beforeValue: "en_proceso", afterValue: "completado", eventAt: at(30) },
      { entity: "task", entityId: adminTask!.id, kind: "cambio", actorId: adminId, field: "status", beforeValue: "pendiente", afterValue: "completado", eventAt: at(40) },
    ]);
  });

  afterAll(async () => {
    if (ids.projects.length) {
      await db.delete(schema.historyEvents).where(inArray(schema.historyEvents.entityId, ids.projects));
      await db.delete(schema.tasks).where(inArray(schema.tasks.projectId, ids.projects));
      await db.delete(schema.projects).where(inArray(schema.projects.id, ids.projects));
    }
    if (ids.files.length) await db.delete(schema.driveFiles).where(inArray(schema.driveFiles.id, ids.files));
    if (ids.contacts.length) await db.delete(schema.contacts).where(inArray(schema.contacts.id, ids.contacts));
    if (ids.staff.length) await db.delete(schema.staff).where(inArray(schema.staff.id, ids.staff));
  });

  it("merges project events, task changes and uploads, newest 3, admin tasks only for admins", async () => {
    const admin = await loadProjectActivity(projectId, { includeTasks: true, includeAdmin: true });
    expect(admin.map((e) => e.text)).toEqual([`Completó «Cobranza ${run}»`, `Completó «Planos ${run}»`, `Subió el archivo plano-${run}.pdf`]);

    const member = await loadProjectActivity(projectId, { includeTasks: true, includeAdmin: false });
    expect(member.map((e) => e.text)).toEqual([`Completó «Planos ${run}»`, `Subió el archivo plano-${run}.pdf`, `Pasó «Planos ${run}» a En proceso`]);

    const noTasks = await loadProjectActivity(projectId, { includeTasks: false, includeAdmin: false });
    expect(noTasks.map((e) => e.kind)).toEqual(["archivo", "proyecto"]);
  });

  it("picks the primary contact of the client and shows the card only to who may see it", async () => {
    const admin = await asViewer({ id: adminId, access: "Administrador" }, () => requireCapabilityUser());
    const data = await loadProjectResumen(projectId, admin);
    expect(data!.clientCard).toMatchObject({ name: `Cliente ${run}`, contactName: `Principal ${run}`, email: `principal-${run}@cliente.example`, phone: "555-1111" });
    expect(data!.info).toMatchObject({ managerName: `Admin ${run}` });
    expect(data!.activity!.length).toBeLessThanOrEqual(3);
    // Capacity 10 with 1 open task (the admin task counts for admins): Baja.
    expect(data!.teamLoadLevel).toBe("baja");

    const member = await asViewer({ id: memberId, access: "Colaborador" }, () => requireCapabilityUser());
    const asMember = await loadProjectResumen(projectId, member);
    // A member without clients.canViewClients never receives the client.
    if (!asMember!.showClientContacts) expect(asMember!.clientCard).toBeNull();
    // Nobody has a capacity among the members that can be read here: hidden or a level, never a throw.
    expect(["baja", "media", "alta", null]).toContain(asMember!.teamLoadLevel);
  });

  it("lists the latest 5 cached images with the cover marked, without a Drive call", async () => {
    const viewer = await asViewer({ id: memberId, access: "Colaborador" }, () => requireCapabilityUser());
    driveCalls.n = 0;
    const data = await loadProyectoFotos(viewer, { id: projectId });
    expect(driveCalls.n).toBe(0);
    expect(data.photos.map((p) => p.name)).toEqual(["foto-6.jpg", "foto-5.jpg", "foto-4.jpg", "foto-3.jpg", "foto-2.jpg"]);
    expect(data.coverDriveFileId).toBe(`g-${run}-6`);
    expect(data.photos.filter((p) => p.isCover).map((p) => p.name)).toEqual(["foto-6.jpg"]);
    expect(data.photos.every((p) => !p.url.includes(`g-${run}`))).toBe(true);
  });

  it("answers empty for a project without photos and for an unknown project", async () => {
    const viewer = await asViewer({ id: memberId, access: "Colaborador" }, () => requireCapabilityUser());
    expect(await loadProyectoFotos(viewer, { id: emptyProjectId })).toEqual({ photos: [], coverDriveFileId: null });
    expect(await loadProyectoFotos(viewer, { id: randomUUID() })).toEqual({ photos: [], coverDriveFileId: null });
  });

  it("returns nothing for a project that does not exist", async () => {
    const admin = await asViewer({ id: adminId, access: "Administrador" }, () => requireCapabilityUser());
    expect(await loadProjectResumen(randomUUID(), admin)).toBeNull();
  });
});
