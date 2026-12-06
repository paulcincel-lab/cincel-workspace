import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ExperienciaProyectosCard } from "@/components/talentos/ExperienciaProyectosCard";
import type { PersonaExperienciaItem } from "@/lib/types/talentos-v2";

const item = (n: number, over: Partial<PersonaExperienciaItem> = {}): PersonaExperienciaItem => ({
  projectId: `p${n}`,
  name: `Proyecto ${n}`,
  coverUrl: null,
  role: "responsable",
  startDate: "2026-01-10",
  endDate: "2026-06-10",
  status: "completado",
  ...over,
});

describe("ExperienciaProyectosCard", () => {
  it("shows an empty message without projects", () => {
    render(<ExperienciaProyectosCard data={{ items: [], total: 0 }} />);
    expect(screen.getByText("Todavía no participa en proyectos.")).toBeTruthy();
    expect(screen.queryByText("Ver todos los proyectos")).toBeNull();
  });

  it("shows 4 projects with role and status, no link when there are 4 or fewer", () => {
    const items = [1, 2, 3, 4].map((n) => item(n, n === 2 ? { status: "activo", role: "coordinador" } : {}));
    render(<ExperienciaProyectosCard data={{ items, total: 4 }} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByText("En obra")).toBeTruthy();
    expect(screen.getByText("Coordinador")).toBeTruthy();
    expect(screen.queryByText("Ver todos los proyectos")).toBeNull();
  });

  it("opens the full list from Ver todos los proyectos", () => {
    const items = [1, 2, 3, 4, 5, 6].map((n) => item(n));
    render(<ExperienciaProyectosCard data={{ items, total: 6 }} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    fireEvent.click(screen.getByText("Ver todos los proyectos"));
    expect(screen.getByText("6 proyectos, del más reciente al más antiguo.")).toBeTruthy();
    expect(screen.getByText("Proyecto 6")).toBeTruthy();
  });
});
