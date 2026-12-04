import { describe, expect, it } from "vitest";

import { formatTrendPct, parseSection, sectionHref, sectionOfHref, trendRangeLabel } from "./sections";

describe("sections URL", () => {
  it("falls back to En proceso for unknown values and for Prospectos without access", () => {
    expect(parseSection(null, true)).toBe("en_proceso");
    expect(parseSection("otra", true)).toBe("en_proceso");
    expect(parseSection("prospectos", false)).toBe("en_proceso");
    expect(parseSection("prospectos", true)).toBe("prospectos");
    expect(parseSection("terminados", false)).toBe("terminados");
  });

  it("builds shareable hrefs and reads them back", () => {
    expect(sectionHref("/proyectos", "en_proceso")).toBe("/proyectos");
    expect(sectionHref("/proyectos", "terminados")).toBe("/proyectos?seccion=terminados");
    expect(sectionOfHref("/proyectos?seccion=terminados")).toBe("terminados");
    expect(sectionOfHref("/proyectos?seccion=prospectos")).toBe("prospectos");
    expect(sectionOfHref("/proyectos")).toBe("en_proceso");
    expect(sectionOfHref(null)).toBe("en_proceso");
  });
});

describe("trend copy", () => {
  it("formats the total as a percentage", () => {
    expect(formatTrendPct(62.5)).toBe("62.5 %");
    expect(formatTrendPct(40)).toBe("40 %");
  });

  it("names the sparkline's range from its dates", () => {
    expect(trendRangeLabel({ from: "2026-11-01", to: "2026-11-30" })).toBe("últimos 30 días");
    expect(trendRangeLabel({ from: "2026-06-30", to: "2026-11-30" })).toBe("últimos 5 meses");
    expect(trendRangeLabel({ from: null, to: null })).toBe("período disponible");
  });
});
