// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ProjectProgressCard } from "./ProjectProgressCard";

afterEach(() => cleanup());

describe("ProjectProgressCard", () => {
  it("empty: no etapa, no chips", () => {
    render(<ProjectProgressCard progress={0} etapa={null} next={null} open={0} overdue={0} />);
    expect(screen.getByText("Sin etapa asignada")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Indicadores" })?.children.length ?? 0).toBe(0);
  });

  it("one etapa: ring label, etapa and fase, chips", () => {
    render(
      <ProjectProgressCard
        progress={42.4}
        etapa={{ name: "Diseño", colorSlot: 2, fase: "Planos" }}
        next={{ label: "Entrega de planos", date: "2026-12-10" }}
        open={1}
        overdue={2}
      />,
    );
    expect(screen.getByRole("img", { name: "Avance 42 %" })).toBeTruthy();
    expect(screen.getByText("Diseño · Planos")).toBeTruthy();
    expect(screen.getByText("1 tarea abierta")).toBeTruthy();
    expect(screen.getByText("2 vencidas")).toBeTruthy();
    expect(screen.getByText(/Próxima: entrega de planos/)).toBeTruthy();
  });

  it("full: plan, etapa track, siguiente, noEtapa ignored and footer", () => {
    render(
      <ProjectProgressCard
        progress={60}
        plan={55}
        etapa={{ name: "Construcción", colorSlot: 3, fase: null }}
        next={null}
        open={5}
        overdue={0}
        blocked={1}
        steps={[
          { etapaId: "e1", key: "diseno", label: "Diseño", state: "done", pct: 100, open: 0, overdue: 0, total: 4, startsOn: null },
          { etapaId: "e2", key: "construccion", label: "Construcción", state: "current", pct: 60, open: 3, overdue: 0, total: 5, startsOn: null },
        ]}
        nextEtapaName="Decoración"
        noEtapa={<p>sin etapa</p>}
        footer={<p>pie</p>}
      />,
    );
    expect(screen.getByRole("img", { name: "Avance 60 %, plan 55 %" })).toBeTruthy();
    expect(screen.getByText("60 % · en curso")).toBeTruthy();
    expect(screen.getByText("Siguiente: Decoración")).toBeTruthy();
    expect(screen.getByText("1 bloqueada")).toBeTruthy();
    expect(screen.queryByText("sin etapa")).toBeNull();
    expect(screen.getByText("pie")).toBeTruthy();
  });
});
