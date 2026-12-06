/**
 * URL state of the Personas overview (#1280, D10). Pure and client-safe: the
 * filters (`?q=`, `?area=`, `?estado=`) live in the URL, the cards / list
 * toggle in the Personas UI store.
 */
import { PersonasOverviewFiltersSchema } from "@/lib/validation/talentos-v2";
import type { PersonasOverviewFilters } from "@/lib/types/talentos-v2";

export const PERSONAS_HREF = "/personas";

export const DEFAULT_PERSONAS_FILTERS: PersonasOverviewFilters = { q: "", area: null, estado: "todos" };

export type PersonasSearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** The overview filters of the URL; invalid values fall back to the defaults. */
export function parsePersonasFilters(params: PersonasSearchParams): PersonasOverviewFilters {
  const parsed = PersonasOverviewFiltersSchema.safeParse({
    q: first(params.q)?.trim() ?? "",
    area: first(params.area)?.trim() || null,
    estado: first(params.estado) || "todos",
  });
  return parsed.success ? parsed.data : DEFAULT_PERSONAS_FILTERS;
}

/** The query string of `filters` (without "?"), keeping the other params of `base`; defaults are left out. */
export function personasFiltersSearch(filters: PersonasOverviewFilters, base?: URLSearchParams): string {
  const params = new URLSearchParams(base);
  for (const key of ["q", "area", "estado"]) params.delete(key);
  const q = filters.q.trim();
  if (q) params.set("q", q);
  if (filters.area) params.set("area", filters.area);
  if (filters.estado !== "todos") params.set("estado", filters.estado);
  return params.toString();
}

/** `/personas` with the filters as the query string. */
export function personasHref(filters: PersonasOverviewFilters): string {
  const search = personasFiltersSearch(filters);
  return search ? `${PERSONAS_HREF}?${search}` : PERSONAS_HREF;
}

/** The profile of a person (the existing PersonaDetail route). */
export function personaHref(id: string): string {
  return `/personas/equipo/${encodeURIComponent(id)}`;
}

/** The tasks of a person (Tareas filtered by responsable). */
export function personaTareasHref(id: string): string {
  return `/tareas?responsable=${encodeURIComponent(id)}`;
}
