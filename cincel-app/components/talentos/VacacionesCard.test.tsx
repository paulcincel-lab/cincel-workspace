// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { perfilFixture } from "./perfil.fixtures";
import { VacacionesCard } from "./VacacionesCard";

afterEach(cleanup);

describe("VacacionesCard", () => {
  it("shows the period, the ring, the totals and the next absence with the year", () => {
    render(<VacacionesCard vacaciones={perfilFixture().vacaciones} />);
    expect(screen.getByText("Periodo 2026")).toBeTruthy();
    expect(screen.getByRole("img", { name: "8 de 16 días disponibles" })).toBeTruthy();
    expect(screen.getByText("16 días totales")).toBeTruthy();
    expect(screen.getByText("Usados").nextElementSibling?.textContent).toBe("8 días");
    expect(screen.getByText("Disponibles").nextElementSibling?.textContent).toBe("8 días");
    expect(screen.getByText("Próxima ausencia")).toBeTruthy();
    expect(screen.getByText(/17 – 21 feb 2027/)).toBeTruthy();
    expect(screen.getByText("(5 días)")).toBeTruthy();
  });

  it("says there is no absence when none is approved", () => {
    render(<VacacionesCard vacaciones={{ ...perfilFixture().vacaciones, next: null }} />);
    expect(screen.getByText("Sin ausencias programadas")).toBeTruthy();
  });

  it("links to Mis vacaciones and to the queue only when asked", () => {
    const { rerender } = render(<VacacionesCard vacaciones={perfilFixture().vacaciones} />);
    expect(screen.queryByRole("link")).toBeNull();
    rerender(<VacacionesCard vacaciones={perfilFixture().vacaciones} showMine showQueue />);
    expect(screen.getByRole("link", { name: "Mis vacaciones" }).getAttribute("href")).toBe("/biblioteca/vacaciones");
    expect(screen.getByRole("link", { name: "Solicitudes del equipo" }).getAttribute("href")).toBe("/biblioteca/vacaciones/equipo");
  });
});
