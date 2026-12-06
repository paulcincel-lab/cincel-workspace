// @vitest-environment node
import { describe, expect, it } from "vitest";

import { analisisFromRow, type StaffAnalysisRow } from "@/lib/personas-v2/analisis-row";

const BASE: StaffAnalysisRow = {
  summary: null,
  destacaEn: null,
  entregaVsPlanDays: null,
  ratingAverage: null,
  ratingCount: null,
  mejoresComentarios: null,
  computedAt: null,
};

describe("analisisFromRow", () => {
  it("is null when the row has no metric", () => {
    expect(analisisFromRow({ ...BASE, summary: "Algo" })).toBeNull();
  });

  it("maps the stored columns", () => {
    const at = new Date("2026-12-12T08:00:00Z");
    expect(
      analisisFromRow({ ...BASE, summary: "Hola", destacaEn: "comercial", entregaVsPlanDays: -1.5, ratingAverage: 4.5, ratingCount: 2, mejoresComentarios: ["Bien"], computedAt: at }),
    ).toEqual({
      summary: "Hola",
      destacaEn: "comercial",
      entregaVsPlanDays: -1.5,
      calificacionClientes: { average: 4.5, count: 2 },
      mejoresComentarios: ["Bien"],
      computedAt: at.toISOString(),
    });
  });

  it("drops a rating without count", () => {
    expect(analisisFromRow({ ...BASE, entregaVsPlanDays: 0, ratingAverage: 4, ratingCount: 0 })?.calificacionClientes).toBeNull();
  });
});
