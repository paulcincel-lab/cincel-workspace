// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { resetPersonasUi, usePersonasUi } from "@/lib/stores/personas-ui";

import { InformacionLaboralCard } from "./InformacionLaboralCard";
import { perfilFixture } from "./perfil.fixtures";

beforeEach(resetPersonasUi);
afterEach(cleanup);

describe("InformacionLaboralCard", () => {
  it("lists antigüedad, ingreso, contrato, área and the leader", () => {
    render(<InformacionLaboralCard perfil={perfilFixture()} />);
    expect(screen.getByText("Antigüedad").nextElementSibling?.textContent).toMatch(/año/);
    expect(screen.getByText("Fecha de ingreso").nextElementSibling?.textContent).toBe("1 abr 2025");
    expect(screen.getByText("Tipo de contrato").nextElementSibling?.textContent).toBe("Tiempo completo");
    expect(screen.getByText("Área").nextElementSibling?.textContent).toBe("Construcción");
    const leader = screen.getByRole("link", { name: "Paul Martínez" });
    expect(leader.getAttribute("href")).toBe("/personas/equipo/00000000-0000-4000-8000-0000000000a2");
  });

  it("shows a dash for what is missing", () => {
    render(
      <InformacionLaboralCard
        perfil={perfilFixture({ area: null, laboral: { hireDate: null, contractType: null, leader: null } })}
      />,
    );
    expect(screen.getByText("Fecha de ingreso").nextElementSibling?.textContent).toBe("—");
    expect(screen.getByText("Tipo de contrato").nextElementSibling?.textContent).toBe("—");
    expect(screen.getByText("Reporta a").nextElementSibling?.textContent).toBe("—");
  });

  it("opens the edit sheet only for who can edit", () => {
    const { rerender } = render(<InformacionLaboralCard perfil={perfilFixture()} />);
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    expect(usePersonasUi.getState().perfilEditOpen).toBe(true);
    rerender(<InformacionLaboralCard perfil={perfilFixture({ can: { ...perfilFixture().can, edit: false } })} />);
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
  });
});
