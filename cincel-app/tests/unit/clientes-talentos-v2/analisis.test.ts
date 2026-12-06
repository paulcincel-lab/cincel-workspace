// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  calificacionClientes,
  cleanSummary,
  computeMetrics,
  daysBetween,
  entregaVsPlan,
  fallbackSummary,
  formatEntregaVsPlan,
  hasAnalisisData,
  mejoresComentarios,
  metricsHash,
  pickDestacaEn,
  type AnalisisTask,
} from "@/lib/personas-v2/analisis";

const ME = "me";
const OTHER = "other";
const t = (staffId: string, kind: AnalisisTask["kind"], dueOn: string, closedOn: string): AnalisisTask => ({ staffId, kind, dueOn, closedOn });

describe("daysBetween", () => {
  it("is positive when the close is after the due date", () => {
    expect(daysBetween("2026-12-01", "2026-12-04")).toBe(3);
    expect(daysBetween("2026-12-04", "2026-12-01")).toBe(-3);
  });
});

describe("entregaVsPlan", () => {
  it("averages only the person's tasks and is null without any", () => {
    expect(entregaVsPlan(ME, [])).toBeNull();
    const tasks = [t(ME, "residencial", "2026-12-10", "2026-12-08"), t(ME, "comercial", "2026-12-10", "2026-12-11"), t(OTHER, "comercial", "2026-12-10", "2026-12-20")];
    expect(entregaVsPlan(ME, tasks)).toBe(-0.5);
  });
});

describe("pickDestacaEn", () => {
  const early = (kind: AnalisisTask["kind"]) => [1, 2, 3].map(() => t(ME, kind, "2026-12-10", "2026-12-08"));
  const late = (kind: AnalisisTask["kind"]) => [1, 2, 3].map(() => t(OTHER, kind, "2026-12-10", "2026-12-14"));

  it("picks the type with the biggest advantage over the team", () => {
    const tasks = [...early("residencial"), ...late("residencial"), ...early("comercial"), ...[1, 2, 3].map(() => t(OTHER, "comercial", "2026-12-10", "2026-12-09"))];
    expect(pickDestacaEn(ME, tasks)).toBe("residencial");
  });

  it("needs three tasks of the person and a better result than the team", () => {
    expect(pickDestacaEn(ME, [...early("oficinas").slice(0, 2), ...late("oficinas")])).toBeNull();
    expect(pickDestacaEn(ME, [...late("oficinas").map((x) => ({ ...x, staffId: ME })), ...early("oficinas").map((x) => ({ ...x, staffId: OTHER }))])).toBeNull();
  });

  it("ignores tasks of projects without a type", () => {
    expect(pickDestacaEn(ME, [...early(null), ...late(null)])).toBeNull();
  });
});

describe("calificacionClientes", () => {
  it("is null without ratings and averages with one decimal", () => {
    expect(calificacionClientes([])).toBeNull();
    expect(calificacionClientes([{ projectId: "a", rating: 5 }, { projectId: "b", rating: 4 }, { projectId: "c", rating: 4 }])).toEqual({ average: 4.3, count: 3 });
  });
});

describe("mejoresComentarios", () => {
  it("keeps feedback only, best score first, at most three", () => {
    const reviews = [
      { score: 3, feedback: "Regular", reviewedOn: "2026-01-01" },
      { score: 5, feedback: " Excelente ", reviewedOn: "2025-01-01" },
      { score: 5, feedback: "Muy bien", reviewedOn: "2026-06-01" },
      { score: 4, feedback: null, reviewedOn: "2026-02-01" },
      { score: 4, feedback: "Bien", reviewedOn: "2026-03-01" },
    ];
    expect(mejoresComentarios(reviews)).toEqual(["Muy bien", "Excelente", "Bien"]);
  });
});

describe("computeMetrics", () => {
  it("hides everything without data", () => {
    const m = computeMetrics({ staffId: ME, tasks: [], ratings: [], reviews: [] });
    expect(hasAnalisisData(m)).toBe(false);
    expect(fallbackSummary(m)).toBeNull();
  });

  it("hashes the same metrics the same way", () => {
    const a = computeMetrics({ staffId: ME, tasks: [t(ME, "otro", "2026-12-10", "2026-12-09")], ratings: [], reviews: [] });
    const b = computeMetrics({ staffId: ME, tasks: [t(ME, "otro", "2026-12-10", "2026-12-09")], ratings: [], reviews: [] });
    expect(metricsHash(a)).toBe(metricsHash(b));
    expect(hasAnalisisData(a)).toBe(true);
  });
});

describe("copy", () => {
  it("formats the delivery against the plan", () => {
    expect(formatEntregaVsPlan(-2)).toBe("2 días antes del plan");
    expect(formatEntregaVsPlan(1)).toBe("1 día después del plan");
    expect(formatEntregaVsPlan(0)).toBe("En la fecha del plan");
  });

  it("writes the fallback summary and trims the model answer", () => {
    const m = computeMetrics({ staffId: ME, tasks: [t(ME, "otro", "2026-12-10", "2026-12-08")], ratings: [{ projectId: "a", rating: 5 }], reviews: [] });
    expect(fallbackSummary(m)).toBe("Entrega 2 días antes del plan, calificación de clientes de 5 de 5.");
    expect(cleanSummary("  Una   frase \n corta ")).toBe("Una frase corta");
    expect(cleanSummary("x".repeat(300))?.length).toBe(200);
    expect(cleanSummary("   ")).toBeNull();
  });
});
