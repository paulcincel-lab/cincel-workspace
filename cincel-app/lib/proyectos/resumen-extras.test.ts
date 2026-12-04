// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  activityEntriesOf,
  clientCardOf,
  loadLevelOfPct,
  projectInfoOf,
  teamLoadLevel,
  type ActivityRow,
} from "@/lib/proyectos/resumen-extras";
import type { ProjectDetail } from "@/lib/types/core";

describe("team load level (P10)", () => {
  it("is Baja under 60 %, Media from 60 to 90 % and Alta over 90 %", () => {
    expect(loadLevelOfPct(0)).toBe("baja");
    expect(loadLevelOfPct(59.9)).toBe("baja");
    expect(loadLevelOfPct(60)).toBe("media");
    expect(loadLevelOfPct(90)).toBe("media");
    expect(loadLevelOfPct(90.1)).toBe("alta");
    expect(loadLevelOfPct(140)).toBe("alta");
  });

  it("adds up the open tasks over the capacities of the members that have one", () => {
    expect(
      teamLoadLevel({ a: { openTotal: 4, capacity: 4 }, b: { openTotal: 2, capacity: 6 }, c: { openTotal: 9, capacity: 0 } }),
    ).toBe("media");
    expect(teamLoadLevel({ a: { openTotal: 10, capacity: 10 } })).toBe("alta");
    expect(teamLoadLevel({ a: { openTotal: 1, capacity: 10 } })).toBe("baja");
  });

  it("is hidden when no member has a capacity", () => {
    expect(teamLoadLevel({})).toBeNull();
    expect(teamLoadLevel({ a: { openTotal: 5, capacity: 0 } })).toBeNull();
  });
});

describe("client card", () => {
  it("takes the first row: the primary person, falling back to the company details", () => {
    const base = { clientId: "c1", clientName: "Grupo Lomas", clientEmail: "hola@lomas.mx", clientPhone: "555", personName: null };
    expect(clientCardOf([])).toBeNull();
    expect(clientCardOf([{ ...base, personName: "Ana", personEmail: "ana@lomas.mx", personPhone: null }])).toEqual({
      clientId: "c1",
      name: "Grupo Lomas",
      contactName: "Ana",
      email: "ana@lomas.mx",
      phone: "555",
    });
    expect(clientCardOf([{ ...base, personEmail: null, personPhone: null }])).toMatchObject({
      contactName: null,
      email: "hola@lomas.mx",
    });
  });
});

describe("project info", () => {
  it("reads the key facts from the project", () => {
    const info = projectInfoOf({
      projectKind: "otro",
      projectType: "Showroom",
      surfaceM2: "120.50",
      scope: "diseno_construccion",
      description: null,
      addressStreet: "Calle 1",
      addressCity: "CDMX",
      addressState: null,
      startDate: "2026-01-05",
      endDate: null,
      manager: { id: "m", name: "Luis" },
    } as unknown as ProjectDetail);
    expect(info).toMatchObject({
      projectKind: "otro",
      projectType: "Showroom",
      surfaceM2: 120.5,
      scope: "diseno_construccion",
      managerName: "Luis",
      endDate: null,
    });
  });
});

describe("activity lines (P11)", () => {
  const row = (extra: Partial<ActivityRow>): ActivityRow => ({
    id: "e",
    at: new Date("2026-11-10T10:00:00Z"),
    entity: "task",
    entityId: "t1",
    kind: "cambio",
    field: "status",
    before: "pendiente",
    after: "en_proceso",
    comment: null,
    actorName: "Ana",
    taskTitle: "Planos",
    statusName: null,
    statusCloses: null,
    ...extra,
  });

  it("keeps the newest 3 and words each kind of event", () => {
    const entries = activityEntriesOf(
      [
        row({ id: "1", after: "completado" }),
        row({ id: "2", entity: "project", entityId: "p1", field: "archivo", before: null, after: "plano.pdf", taskTitle: null }),
        row({ id: "3", field: "customStatusId", statusName: "En revisión", statusCloses: false }),
        row({ id: "4" }),
      ],
      "p1",
    );
    expect(entries.map((e) => e.id)).toEqual(["1", "2", "3"]);
    expect(entries[0]).toMatchObject({ text: "Completó «Planos»", kind: "tarea", href: "/tareas?tarea=t1", actorName: "Ana" });
    expect(entries[1]).toMatchObject({ text: "Subió el archivo plano.pdf", kind: "archivo", href: "/proyectos/p1" });
    expect(entries[2]!.text).toBe("Pasó «Planos» a En revisión");
  });

  it("words the creation once and hides empty changes and its sibling events", () => {
    const entries = activityEntriesOf(
      [
        row({ id: "m", entity: "project", field: "members", before: "0", after: "2", taskTitle: null }),
        row({ id: "c", entity: "project", field: "client", before: null, after: "11111111-2222-4333-8444-555555555555", taskTitle: null }),
        row({ id: "n", entity: "project", field: "created", before: null, after: "QA", taskTitle: null }),
      ],
      "p1",
    );
    expect(entries.map((e) => e.text)).toEqual(["Creó el proyecto"]);
  });

  it("counts a closing custom status as a completion", () => {
    const [entry] = activityEntriesOf([row({ field: "customStatusId", statusName: "Entregada", statusCloses: true })], "p1");
    expect(entry!.text).toBe("Completó «Planos»");
  });

  it("does not print ids of project changes", () => {
    const entries = activityEntriesOf(
      [row({ entity: "project", field: "managerId", before: "uuid-a", after: "uuid-b", taskTitle: null })],
      "p1",
    );
    // Both sides are ids with no name, so the change has nothing to show and is left out.
    expect(entries).toEqual([]);
  });
});
