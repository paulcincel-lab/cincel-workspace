import type { ClienteEstado, ClientesFilters } from "@/lib/types/clientes-v2";

/** The page header copy of `/clientes`. */
export const CLIENTES_PAGE_TITLE = "Clientes";
export const CLIENTES_PAGE_DESCRIPTION = "Gestiona la relación con clientes y oportunidades comerciales.";

/** The filters Clientes opens with (the same ones `parseClientesFilters` falls back to). */
export const DEFAULT_CLIENTES_FILTERS: ClientesFilters = {
  q: "",
  estado: null,
  tipo: null,
  giro: null,
  orderBy: "name",
  orderDir: "asc",
};

const FILTER_PARAMS = ["q", "estado", "tipo", "giro", "orden", "dir"] as const;

/** The query string of `filters` over `base`: the other params (e.g. `seccion`) are kept, defaults are left out. */
export function clientesFiltersSearch(filters: ClientesFilters, base: URLSearchParams): string {
  const next = new URLSearchParams(base);
  for (const key of FILTER_PARAMS) next.delete(key);
  const q = filters.q.trim();
  if (q) next.set("q", q);
  if (filters.estado) next.set("estado", filters.estado);
  if (filters.tipo) next.set("tipo", filters.tipo);
  if (filters.giro) next.set("giro", filters.giro);
  if (filters.orderBy !== DEFAULT_CLIENTES_FILTERS.orderBy) next.set("orden", filters.orderBy);
  if (filters.orderDir !== DEFAULT_CLIENTES_FILTERS.orderDir) next.set("dir", filters.orderDir);
  return next.toString();
}

/** Whether any filter narrows the list. */
export function hasClientesFilters(filters: ClientesFilters): boolean {
  return Boolean(filters.q.trim() || filters.estado || filters.tipo || filters.giro);
}

/** Badge variant of a client's estado (theme variants only). */
export function clienteEstadoVariant(estado: ClienteEstado): "success" | "secondary" | "warning" | "outline" {
  if (estado === "activo") return "success";
  if (estado === "en_curso") return "secondary";
  if (estado === "en_pausa") return "warning";
  return "outline";
}

/** "3 proyectos", "1 proyecto". */
export function projectCountText(n: number): string {
  return `${n} ${n === 1 ? "proyecto" : "proyectos"}`;
}
