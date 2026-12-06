import { describe, expect, it } from "vitest";

import { activosSummary, cargaLabel, cargaText, formatCount, projectsText } from "./view";

describe("Personas overview texts", () => {
  it("pluralizes proyectos", () => {
    expect(projectsText(0)).toBe("0 proyectos");
    expect(projectsText(1)).toBe("1 proyecto");
    expect(projectsText(3)).toBe("3 proyectos");
  });

  it("formats numbers es-MX", () => {
    expect(formatCount(1234)).toBe("1,234");
  });

  it("labels the carga, and hides it without capacity", () => {
    expect(cargaLabel({ name: "Ana", loadPct: 80 })).toBe("Carga de Ana: 80 %");
    expect(cargaLabel({ name: "Ana", loadPct: null })).toBeNull();
    expect(cargaText(120)).toBe("120 %");
  });

  it("summarizes the ring", () => {
    expect(activosSummary(8, 2)).toBe("Activos 8, en vacaciones 2");
  });
});
