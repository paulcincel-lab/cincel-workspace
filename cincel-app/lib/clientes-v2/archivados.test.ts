import { describe, expect, it } from "vitest";

import { archiveDescription, archiveTitle, archivadosSearch, withoutArchivado } from "./archivados";

describe("archive confirmation copy", () => {
  it("names the client", () => {
    expect(archiveTitle("Grupo Alfa")).toBe("¿Archivar a «Grupo Alfa»?");
  });

  it("says nothing about projects when none is en curso", () => {
    expect(archiveDescription(0)).not.toMatch(/en curso/);
  });

  it("says how many projects en curso stay as they are", () => {
    expect(archiveDescription(1)).toMatch(/1 proyecto en curso\. Seguirá igual/);
    expect(archiveDescription(3)).toMatch(/3 proyectos en curso\. Seguirán igual/);
  });
});

describe("archivadosSearch", () => {
  it("writes q and giro and keeps the other params", () => {
    const out = archivadosSearch({ q: " alfa ", giro: "Retail" }, new URLSearchParams("seccion=archivados"));
    expect(new URLSearchParams(out).get("q")).toBe("alfa");
    expect(new URLSearchParams(out).get("giro")).toBe("Retail");
    expect(new URLSearchParams(out).get("seccion")).toBe("archivados");
  });

  it("drops empty filters", () => {
    const out = archivadosSearch({ q: "  ", giro: null }, new URLSearchParams("q=x&giro=y&seccion=archivados"));
    expect(out).toBe("seccion=archivados");
  });
});

describe("withoutArchivado", () => {
  it("removes the row and keeps the giros", () => {
    const row = { id: "a", name: "A", legalName: null, industry: null, projectCount: 0, lastProject: null, archivedAt: "2026-12-01T00:00:00Z", coverUrl: null };
    const data = withoutArchivado({ rows: [row, { ...row, id: "b" }], giros: ["Retail"] }, "a");
    expect(data.rows.map((r) => r.id)).toEqual(["b"]);
    expect(data.giros).toEqual(["Retail"]);
  });
});
