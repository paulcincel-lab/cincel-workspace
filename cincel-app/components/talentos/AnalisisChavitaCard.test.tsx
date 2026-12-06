// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PersonaAnalisis } from "@/lib/types/talentos-v2";

vi.mock("@/lib/query/options/talentos-v2", () => ({ personaAnalisisOptions: () => ({}) }));

import { AnalisisChavitaCard } from "./AnalisisChavitaCard";

afterEach(() => cleanup());

const FULL: PersonaAnalisis = {
  summary: "Entrega antes del plan en proyectos residenciales.",
  destacaEn: "residencial",
  entregaVsPlanDays: -2.5,
  calificacionClientes: { average: 4.5, count: 3 },
  mejoresComentarios: ["Excelente comunicación con el cliente"],
  computedAt: "2026-12-12T08:00:00.000Z",
};

const EMPTY: PersonaAnalisis = { summary: null, destacaEn: null, entregaVsPlanDays: null, calificacionClientes: null, mejoresComentarios: [], computedAt: null };

describe("AnalisisChavitaCard", () => {
  it("shows the summary and every metric", () => {
    render(<AnalisisChavitaCard analisis={FULL} />);
    expect(screen.getByText("Análisis de Chavita")).toBeTruthy();
    expect(screen.getByText("Entrega antes del plan en proyectos residenciales.")).toBeTruthy();
    expect(screen.getByText("Residencial")).toBeTruthy();
    expect(screen.getByText("2.5 días antes del plan")).toBeTruthy();
    expect(screen.getByText("4.5 de 5 · 3 proyectos")).toBeTruthy();
    expect(screen.getByText("“Excelente comunicación con el cliente”")).toBeTruthy();
    expect(screen.getByText("Actualizado el 12 dic 2026")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cómo se calcula el análisis" })).toBeTruthy();
  });

  it("hides the rows without data", () => {
    render(<AnalisisChavitaCard analisis={{ ...EMPTY, entregaVsPlanDays: 1 }} />);
    expect(screen.getByText("1 día después del plan")).toBeTruthy();
    expect(screen.queryByText("Destaca en")).toBeNull();
    expect(screen.queryByText("Calificación de clientes")).toBeNull();
    expect(screen.queryByText("Mejores comentarios")).toBeNull();
  });

  it("renders nothing when there is nothing to show", () => {
    const { container } = render(<AnalisisChavitaCard analisis={EMPTY} />);
    expect(container.innerHTML).toBe("");
  });

  it("has no serious accessibility violations", async () => {
    const { container } = render(<AnalisisChavitaCard analisis={FULL} />);
    const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(results.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
  });
});
