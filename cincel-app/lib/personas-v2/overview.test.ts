import { describe, expect, it } from "vitest";

import { buildPersonasOverview, loadPercent, matchesFilters, type OverviewPerson } from "@/lib/personas-v2/overview";

const person = (id: string, patch: Partial<OverviewPerson> = {}): OverviewPerson => ({
  id,
  name: id,
  email: null,
  puesto: null,
  area: null,
  capacity: 10,
  hasPhoto: false,
  openTasks: 0,
  activeProjects: 0,
  onVacation: false,
  skills: [],
  ...patch,
});

const ALL = { q: "", area: null, estado: "todos" } as const;

describe("loadPercent", () => {
  it("is open tasks over capacity, rounded, and null without capacity", () => {
    expect(loadPercent(7, 10)).toBe(70);
    expect(loadPercent(1, 3)).toBe(33);
    expect(loadPercent(12, 10)).toBe(120);
    expect(loadPercent(3, 0)).toBeNull();
  });
});

describe("buildPersonasOverview", () => {
  const team = [
    person("ana", { area: "Diseño", onVacation: true }),
    person("bruno", { area: "Construcción", openTasks: 5, activeProjects: 2, hasPhoto: true }),
    person("carla", { area: "Diseño" }),
    person("diego"),
  ];

  it("counts the team, the áreas in etapa order and Activos against En vacaciones", () => {
    const out = buildPersonasOverview(team, ["Dirección", "Diseño", "Construcción"], ALL);
    expect(out.total).toBe(4);
    expect(out.areas).toEqual([
      { area: "Diseño", count: 2 },
      { area: "Construcción", count: 1 },
    ]);
    expect(out.activos).toBe(3);
    expect(out.enVacaciones).toBe(1);
    expect(out.cards).toHaveLength(4);
  });

  it("builds the card: photo route, active projects and load", () => {
    const card = buildPersonasOverview(team, [], ALL).cards.find((c) => c.id === "bruno")!;
    expect(card).toMatchObject({ photoUrl: "/api/staff/bruno/photo", activeProjects: 2, loadPct: 50, area: "Construcción" });
  });

  it("filters the cards only; the tiles keep the whole team", () => {
    const out = buildPersonasOverview(team, [], { q: "", area: "Diseño", estado: "activos" });
    expect(out.cards.map((c) => c.id)).toEqual(["carla"]);
    expect(out.total).toBe(4);
    expect(out.enVacaciones).toBe(1);
  });
});

describe("matchesFilters", () => {
  it("matches name, puesto and habilidades without case or accents", () => {
    const p = person("ana", { name: "Ana Pérez", puesto: "Arquitecta", skills: ["Renders 3D"] });
    expect(matchesFilters(p, { ...ALL, q: "perez" })).toBe(true);
    expect(matchesFilters(p, { ...ALL, q: "ARQUI" })).toBe(true);
    expect(matchesFilters(p, { ...ALL, q: "render" })).toBe(true);
    expect(matchesFilters(p, { ...ALL, q: "obra" })).toBe(false);
  });

  it("filters by estado", () => {
    const away = person("a", { onVacation: true });
    expect(matchesFilters(away, { ...ALL, estado: "vacaciones" })).toBe(true);
    expect(matchesFilters(away, { ...ALL, estado: "activos" })).toBe(false);
  });
});
