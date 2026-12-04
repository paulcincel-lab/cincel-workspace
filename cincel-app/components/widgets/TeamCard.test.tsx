// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { TeamCard } from "./TeamCard";

afterEach(() => cleanup());

const member = (n: number) => ({ staffId: `s${n}`, name: `Persona ${n}`, loadPct: 50 });

describe("TeamCard", () => {
  it("empty: no manager, no team, no badge", () => {
    render(<TeamCard manager={null} members={[]} level={null} />);
    expect(screen.getByText("Sin responsable")).toBeTruthy();
    expect(screen.getByText("Este proyecto aún no tiene equipo")).toBeTruthy();
    expect(screen.queryByText(/Carga/)).toBeNull();
  });

  it("one member: manager row and level badge", () => {
    render(<TeamCard manager={{ staffId: "m", name: "Ana López" }} members={[member(1)]} level="media" />);
    expect(screen.getByText("Responsable")).toBeTruthy();
    expect(screen.getByText("Ana López")).toBeTruthy();
    expect(screen.getByText("Carga media").getAttribute("data-level")).toBe("media");
  });

  it("lists every member with name and role, and the team size", () => {
    const members = [1, 2, 3, 4, 5].map((n) => ({ ...member(n), role: n === 1 ? "Arquitecta" : null }));
    render(<TeamCard manager={{ staffId: "m", name: "Ana López" }} members={members} level="alta" />);
    expect(screen.getByText("Equipo · 6 personas")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByText("Persona 5")).toBeTruthy();
    expect(screen.getByText("Arquitecta")).toBeTruthy();
    expect(screen.getByText("Carga alta")).toBeTruthy();
  });

  it("singular team size", () => {
    render(<TeamCard manager={null} members={[member(1)]} level={null} />);
    expect(screen.getByText("Equipo · 1 persona")).toBeTruthy();
  });
});
