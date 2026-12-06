// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { PersonaCard } from "@/components/talentos/PersonaCard";
import { PersonasList, personaRowActions } from "@/components/talentos/PersonasList";
import type { PersonaCardData } from "@/lib/types/talentos-v2";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/personas",
  useSearchParams: () => new URLSearchParams(),
}));

const ANA: PersonaCardData = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Ana Pérez",
  photoUrl: null,
  puesto: "Diseñadora",
  area: "Diseño",
  onVacation: false,
  activeProjects: 3,
  loadPct: 80,
  email: "ana@cincel.test",
};

afterEach(cleanup);

describe("PersonaCard", () => {
  it("shows name, puesto, área, proyectos and the carga with its label", () => {
    render(<PersonaCard person={ANA} />);
    expect(screen.getByRole("link", { name: "Ana Pérez" }).getAttribute("href")).toBe(`/personas/equipo/${ANA.id}`);
    expect(screen.getByText("Diseñadora")).toBeTruthy();
    expect(screen.getByText("Diseño")).toBeTruthy();
    expect(screen.getByText("3 proyectos")).toBeTruthy();
    expect(screen.getByText("80 %")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Carga de Ana Pérez: 80 %" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Acciones de Ana Pérez" })).toBeTruthy();
  });

  it("hides the carga without capacity and marks vacations", () => {
    render(<PersonaCard person={{ ...ANA, loadPct: null, onVacation: true, activeProjects: 1 }} />);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByText("1 proyecto")).toBeTruthy();
    expect(screen.getByText("En vacaciones")).toBeTruthy();
  });
});

describe("PersonasList", () => {
  it("renders a row per person with the same fields", () => {
    render(<PersonasList people={[ANA, { ...ANA, id: "22222222-2222-4222-8222-222222222222", name: "Luis Gómez", loadPct: null }]} />);
    expect(screen.getByRole("table", { name: "Personas del equipo" })).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(screen.getByRole("link", { name: "Luis Gómez" })).toBeTruthy();
    expect(screen.getAllByText("3 proyectos")).toHaveLength(2);
  });
});

describe("personaRowActions", () => {
  const go = { push: vi.fn(), open: vi.fn() };

  it("offers perfil, tareas, correo and Cutto when there is an email", () => {
    const actions = personaRowActions(ANA, go);
    expect(actions.slice(0, 3).map((a) => a.label)).toEqual(["Ver perfil", "Ver tareas", "Correo"]);
    actions[0].onSelect();
    expect(go.push).toHaveBeenCalledWith(`/personas/equipo/${ANA.id}`);
    actions[1].onSelect();
    expect(go.push).toHaveBeenCalledWith(`/tareas?responsable=${ANA.id}`);
    actions[2].onSelect();
    expect(go.open).toHaveBeenCalledWith("mailto:ana@cincel.test");
  });

  it("drops correo and Cutto without an email", () => {
    expect(personaRowActions({ ...ANA, email: null }, go).map((a) => a.id)).toEqual(["perfil", "tareas"]);
  });
});
