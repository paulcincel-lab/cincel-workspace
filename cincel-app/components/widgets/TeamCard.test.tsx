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

  it("full: overflow count and all names for screen readers", () => {
    render(<TeamCard manager={null} members={[1, 2, 3, 4, 5].map(member)} level="alta" />);
    expect(screen.getByText("+1")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Persona 1, Persona 2, Persona 3, Persona 4, Persona 5" })).toBeTruthy();
    expect(screen.getByText("Carga alta")).toBeTruthy();
  });
});
