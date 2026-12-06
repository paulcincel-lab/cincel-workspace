// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { createClienteDocsLister } from "@/lib/clientes-v2/documentos";
import {
  assembleClienteFicha,
  computeClienteEstado,
  computeRelationLevel,
  monthsBetween,
  sortProjectsLatestFirst,
  type ClienteProjectInput,
} from "@/lib/clientes-v2/ficha";

const NOW = new Date("2026-12-06T12:00:00Z");

function project(over: Partial<ClienteProjectInput> & { id: string }): ClienteProjectInput {
  return {
    name: `Proyecto ${over.id}`,
    status: "completado",
    scope: null,
    surfaceM2: null,
    startDate: null,
    endDate: null,
    closedAt: null,
    createdAt: new Date("2025-01-01T00:00:00Z"),
    coverDriveFileId: null,
    coverUpdatedAt: null,
    photosFolderId: null,
    ...over,
  };
}

describe("estado (D3)", () => {
  it("is Activo with no projects or one en curso", () => {
    expect(computeClienteEstado([])).toBe("activo");
    expect(computeClienteEstado([{ status: "completado" }, { status: "activo" }])).toBe("activo");
  });
  it("is the state of the latest project otherwise", () => {
    expect(computeClienteEstado([{ status: "pausado" }, { status: "completado" }])).toBe("en_pausa");
    expect(computeClienteEstado([{ status: "completado" }, { status: "pausado" }])).toBe("terminado");
  });
});

describe("nivel de relación (D7)", () => {
  it("is 0 without projects", () => {
    expect(computeRelationLevel({ projectsDone: 0, projectsInProgress: 0, lastProjectAt: null, now: NOW })).toBe(0);
  });
  it("is 100 with 5 done, 2 en curso", () => {
    expect(computeRelationLevel({ projectsDone: 5, projectsInProgress: 2, lastProjectAt: NOW, now: NOW })).toBe(100);
  });
  it("loses recency with the months since the last project", () => {
    const base = { projectsDone: 1, projectsInProgress: 0, now: NOW };
    const recent = computeRelationLevel({ ...base, lastProjectAt: new Date("2026-12-01T00:00:00Z") });
    const old = computeRelationLevel({ ...base, lastProjectAt: new Date("2024-06-01T00:00:00Z") });
    expect(recent).toBe(40);
    expect(old).toBe(10);
  });
  it("counts whole months", () => {
    expect(monthsBetween(new Date("2026-01-15T00:00:00Z"), new Date("2026-03-14T00:00:00Z"))).toBe(1);
    expect(monthsBetween(new Date("2027-01-01T00:00:00Z"), NOW)).toBe(0);
  });
});

describe("assembleClienteFicha", () => {
  const contact = {
    id: "c1",
    name: "Constructora Norte",
    kind: "empresa" as const,
    email: null,
    phone: null,
    website: "https://norte.example",
    location: "Monterrey",
    acquisitionChannel: null,
    legalName: "Norte SA",
    industry: "Retail",
    archivedAt: null,
    createdAt: new Date("2024-03-10T00:00:00Z"),
  };
  const viewer = { staffId: "s1", isAdmin: false };
  const can = { edit: true, archive: true, delete: false };

  it("orders projects, picks the cover and fills the relation", () => {
    const ficha = assembleClienteFicha({
      contact,
      people: [
        { id: "p1", name: "Zoe", role: null, phone: "555", email: "z@x.mx", isPrimary: false, sortOrder: 0 },
        { id: "p2", name: "Ana", role: "Compras", phone: null, email: "a@x.mx", isPrimary: true, sortOrder: 5 },
      ],
      projects: [
        project({ id: "a", startDate: "2025-02-01", scope: "diseno", surfaceM2: "120.5" }),
        project({ id: "b", startDate: "2026-05-01", status: "activo", coverUpdatedAt: new Date("2026-06-01T00:00:00Z") }),
      ],
      notes: [
        { id: "n1", authorId: "s1", authorName: "Luz", hasAuthorPhoto: true, body: "Hola", createdAt: NOW },
        { id: "n2", authorId: "s2", authorName: "Rey", hasAuthorPhoto: false, body: "Adiós", createdAt: NOW },
        { id: "n3", authorId: null, authorName: null, hasAuthorPhoto: false, body: "Antigua", createdAt: NOW },
      ],
      notesTotal: 7,
      documents: null,
      viewer,
      can,
      now: NOW,
    });
    expect(ficha.contacts.map((c) => c.name)).toEqual(["Ana", "Zoe"]);
    expect(ficha.email).toBe("a@x.mx");
    expect(ficha.phone).toBe("555");
    expect(ficha.projects.map((p) => p.id)).toEqual(["b", "a"]);
    expect(ficha.projects[1]).toMatchObject({ scope: "Diseño", surfaceM2: 120.5, estado: "terminado" });
    expect(ficha.coverUrl).toContain("/api/proyectos/b/cover");
    expect(ficha.relation).toMatchObject({
      estado: "activo",
      since: "2025-02-01",
      projectsDone: 1,
      projectsInProgress: 1,
      lastProject: { id: "b", name: "Proyecto b" },
    });
    expect(ficha.info).toMatchObject({ legalName: "Norte SA", industry: "Retail", address: "Monterrey" });
    expect(ficha.notes.total).toBe(7);
    expect(ficha.notes.latest.map((n) => n.canEdit)).toEqual([true, false, false]);
    expect(ficha.notes.latest[0]!.authorPhotoUrl).toBe("/api/staff/s1/photo");
    expect(ficha.documents).toBeNull();
  });

  it("falls back to the creation date and initials without projects", () => {
    const ficha = assembleClienteFicha({
      contact,
      people: [],
      projects: [],
      notes: [],
      notesTotal: 0,
      documents: [],
      viewer: { staffId: "s1", isAdmin: true },
      can,
      now: NOW,
    });
    expect(ficha.coverUrl).toBeNull();
    expect(ficha.relation).toMatchObject({ estado: "activo", since: "2024-03-10", level: 0, lastProject: null });
  });
});

describe("Documentos del cliente (D8)", () => {
  const file = (id: string, modifiedTime: string) => ({ id, name: id, mimeType: "application/pdf", modifiedTime });

  it("merges the folders newest first and caches each one", async () => {
    const listAll = vi.fn(async ({ parentId }: { parentId?: string }) =>
      parentId === "f1" ? [file("a", "2026-01-01T00:00:00Z")] : [file("b", "2026-03-01T00:00:00Z")],
    );
    let t = 0;
    const lister = createClienteDocsLister({ getDrive: () => ({ listAll }), now: () => t });
    const projects = [
      { id: "p1", name: "Uno", clientFolderId: "f1" },
      { id: "p2", name: "Dos", clientFolderId: "f2" },
      { id: "p3", name: "Tres", clientFolderId: null },
    ];
    const docs = await lister.list(projects);
    expect(docs?.map((d) => [d.driveFileId, d.projectName])).toEqual([
      ["b", "Dos"],
      ["a", "Uno"],
    ]);
    await lister.list(projects);
    expect(listAll).toHaveBeenCalledTimes(2);
    t = 5 * 60_000 + 1;
    await lister.list(projects);
    expect(listAll).toHaveBeenCalledTimes(4);
  });

  it("is null without Drive or when every folder fails, empty without folders", async () => {
    const projects = [{ id: "p1", name: "Uno", clientFolderId: "f1" }];
    expect(await createClienteDocsLister({ getDrive: () => null }).list(projects)).toBeNull();
    expect(await createClienteDocsLister({ getDrive: () => null }).list([])).toEqual([]);
    const failing = createClienteDocsLister({
      getDrive: () => ({ listAll: async () => Promise.reject(new Error("boom")) }),
    });
    expect(await failing.list(projects)).toBeNull();
  });

  it("keeps the good folders when one fails", async () => {
    const lister = createClienteDocsLister({
      getDrive: () => ({
        listAll: async (opts) => (opts?.parentId === "f1" ? Promise.reject(new Error("x")) : [file("ok", "2026-02-01T00:00:00Z")]),
      }),
    });
    const docs = await lister.list([
      { id: "p1", name: "Uno", clientFolderId: "f1" },
      { id: "p2", name: "Dos", clientFolderId: "f2" },
    ]);
    expect(docs?.map((d) => d.driveFileId)).toEqual(["ok"]);
  });
});

describe("sortProjectsLatestFirst", () => {
  it("falls back to creation when there is no start date", () => {
    const a = project({ id: "a", startDate: "2025-01-01" });
    const b = project({ id: "b", createdAt: new Date("2026-02-02T00:00:00Z") });
    expect(sortProjectsLatestFirst([a, b]).map((p) => p.id)).toEqual(["b", "a"]);
  });
});
