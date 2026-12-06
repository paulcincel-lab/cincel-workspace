/**
 * Pure shaping of the Personas overview (#1279, D12): joins the active team
 * with its loads, projects and absences today into the KPIs and cards of
 * `PersonasOverview`. Client-safe; the reads live in `lib/loaders/talentos-v2.ts`.
 */
import type { PersonaCardData, PersonasOverview, PersonasOverviewFilters } from "@/lib/types/talentos-v2";

function foldText(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
}

export type OverviewPerson = {
  id: string;
  name: string;
  email: string | null;
  puesto: string | null;
  area: string | null;
  capacity: number;
  hasPhoto: boolean;
  /** Open tasks assigned to the person. */
  openTasks: number;
  activeProjects: number;
  onVacation: boolean;
  /** The person's habilidades (D17), only read when the text filter is set. */
  skills: string[];
};

/** D12: open tasks over `staff.capacity` (ADR 0006), rounded; null without capacity. */
export function loadPercent(openTasks: number, capacity: number): number | null {
  if (!(capacity > 0)) return null;
  return Math.round((openTasks / capacity) * 100);
}

function toCard(person: OverviewPerson): PersonaCardData {
  return {
    id: person.id,
    name: person.name,
    photoUrl: person.hasPhoto ? `/api/staff/${person.id}/photo` : null,
    puesto: person.puesto,
    area: person.area,
    onVacation: person.onVacation,
    activeProjects: person.activeProjects,
    loadPct: loadPercent(person.openTasks, person.capacity),
    email: person.email,
  };
}

/** Whether the person passes the text, área and estado filters. */
export function matchesFilters(person: OverviewPerson, filters: PersonasOverviewFilters): boolean {
  if (filters.area !== null && person.area !== filters.area) return false;
  if (filters.estado === "activos" && person.onVacation) return false;
  if (filters.estado === "vacaciones" && !person.onVacation) return false;
  const q = foldText(filters.q);
  if (q === "") return true;
  return [person.name, person.puesto ?? "", ...person.skills].some((text) => foldText(text).includes(q));
}

/**
 * The tiles count the whole active team and ignore the filters, so they stay
 * put while the cards narrow down. `areaOrder` is the etapa order; an área
 * nobody is in gets no tile.
 */
export function buildPersonasOverview(
  people: OverviewPerson[],
  areaOrder: string[],
  filters: PersonasOverviewFilters,
): PersonasOverview {
  const counts = new Map<string, number>();
  for (const person of people) {
    if (person.area) counts.set(person.area, (counts.get(person.area) ?? 0) + 1);
  }
  const ordered = [...areaOrder.filter((area) => counts.has(area))];
  for (const area of [...counts.keys()].sort((a, b) => a.localeCompare(b, "es"))) {
    if (!ordered.includes(area)) ordered.push(area);
  }
  const enVacaciones = people.filter((person) => person.onVacation).length;
  return {
    total: people.length,
    areas: ordered.map((area) => ({ area, count: counts.get(area) ?? 0 })),
    activos: people.length - enVacaciones,
    enVacaciones,
    cards: people.filter((person) => matchesFilters(person, filters)).map(toCard),
  };
}
