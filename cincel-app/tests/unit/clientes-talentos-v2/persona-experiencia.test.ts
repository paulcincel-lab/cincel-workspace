import { describe, expect, it } from "vitest";

import {
  buildExperiencia,
  EXPERIENCIA_MAX,
  roleOnProject,
  sortExperiencia,
  toExperienciaItem,
  type ExperienciaProjectRow,
} from "@/lib/personas-v2/experiencia";

const row = (over: Partial<ExperienciaProjectRow> = {}): ExperienciaProjectRow => ({
  id: "p1",
  name: "Platzi",
  status: "completado",
  startDate: "2026-02-01",
  endDate: "2026-10-01",
  createdAt: "2026-01-01T00:00:00Z",
  managerId: null,
  coordinatorId: null,
  coverDriveFileId: null,
  coverUpdatedAt: null,
  photosFolderId: null,
  ...over,
});

describe("experiencia en proyectos", () => {
  it("picks the highest role: responsable, coordinador, then miembro", () => {
    expect(roleOnProject("s", row({ managerId: "s", coordinatorId: "s" }))).toBe("responsable");
    expect(roleOnProject("s", row({ coordinatorId: "s" }))).toBe("coordinador");
    expect(roleOnProject("s", row({ managerId: "x" }))).toBe("miembro");
  });

  it("sorts newest first by start date, falling back to creation, with a stable tie-break", () => {
    const sorted = sortExperiencia([
      row({ id: "a", startDate: "2025-01-01" }),
      row({ id: "c", startDate: null, createdAt: "2026-06-15T00:00:00Z" }),
      row({ id: "b", startDate: "2026-02-01" }),
      row({ id: "d", startDate: "2026-02-01" }),
    ]);
    expect(sorted.map((r) => r.id)).toEqual(["c", "b", "d", "a"]);
  });

  it("builds the cover URL only when the project has a cover", () => {
    expect(toExperienciaItem("s", row()).coverUrl).toBeNull();
    const withCover = toExperienciaItem("s", row({ coverDriveFileId: "f", coverUpdatedAt: "2026-03-01T00:00:00Z" }));
    expect(withCover.coverUrl).toMatch(/^\/api\/proyectos\/p1\/cover\?w=128&v=\d+$/);
  });

  it("maps the item and keeps total at least the number of items", () => {
    const data = buildExperiencia("s", [row({ managerId: "s", status: "activo" })], 0);
    expect(data.total).toBe(1);
    expect(data.items[0]).toEqual({
      projectId: "p1",
      name: "Platzi",
      coverUrl: null,
      role: "responsable",
      startDate: "2026-02-01",
      endDate: "2026-10-01",
      status: "activo",
    });
  });

  it("caps the items but keeps the real total", () => {
    const rows = Array.from({ length: EXPERIENCIA_MAX + 5 }, (_, i) => row({ id: `p${i}` }));
    const data = buildExperiencia("s", rows, rows.length);
    expect(data.items).toHaveLength(EXPERIENCIA_MAX);
    expect(data.total).toBe(EXPERIENCIA_MAX + 5);
  });
});
