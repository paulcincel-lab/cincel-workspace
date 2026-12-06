/**
 * URLs and URL state of the Clientes area (#1268, D1). Pure and client-safe.
 * `/clientes?seccion=activos|potenciales|archivados` (default activos) and
 * `/clientes/[id]?tab=...`; the filters of each section live in the URL.
 */
import {
  ArchivadosFiltersSchema,
  ClientesFiltersSchema,
  PotencialesFiltersSchema,
} from "@/lib/validation/clientes-v2";
import type { ArchivadosFilters, ClientesFilters, PotencialesFilters } from "@/lib/types/clientes-v2";

export const CLIENTES_HREF = "/clientes";

export const CLIENTES_SECCIONES = ["activos", "potenciales", "archivados"] as const;
export type ClientesSeccion = (typeof CLIENTES_SECCIONES)[number];

export const CLIENTE_TABS = ["resumen", "proyectos", "documentos", "contactos", "notas"] as const;
export type ClienteTab = (typeof CLIENTE_TABS)[number];

export type ClientesSearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** The section from `?seccion=`; anything unknown opens Activos. */
export function parseClientesSeccion(value: string | string[] | undefined): ClientesSeccion {
  const raw = first(value);
  return (CLIENTES_SECCIONES as readonly string[]).includes(raw ?? "") ? (raw as ClientesSeccion) : "activos";
}

/** The tab from `?tab=`; anything unknown opens Resumen. */
export function parseClienteTab(value: string | string[] | undefined): ClienteTab {
  const raw = first(value);
  return (CLIENTE_TABS as readonly string[]).includes(raw ?? "") ? (raw as ClienteTab) : "resumen";
}

/** `/clientes` or `/clientes?seccion=...` (Activos is the bare path). */
export function clientesSeccionHref(seccion: ClientesSeccion): string {
  return seccion === "activos" ? CLIENTES_HREF : `${CLIENTES_HREF}?seccion=${seccion}`;
}

/** `/clientes/<id>` (with `?tab=` unless it is Resumen). */
export function clienteHref(id: string, tab: ClienteTab = "resumen"): string {
  const path = `${CLIENTES_HREF}/${encodeURIComponent(id)}`;
  return tab === "resumen" ? path : `${path}?tab=${tab}`;
}

const SORT_COLUMNS = ["name", "projects", "since"] as const;

/** The Clientes activos filters of the URL; invalid values fall back to the defaults. */
export function parseClientesFilters(params: ClientesSearchParams): ClientesFilters {
  const orderBy = first(params.orden);
  const parsed = ClientesFiltersSchema.safeParse({
    q: first(params.q)?.trim() ?? "",
    estado: first(params.estado) || null,
    tipo: first(params.tipo) || null,
    giro: first(params.giro) || null,
    orderBy: (SORT_COLUMNS as readonly string[]).includes(orderBy ?? "") ? orderBy : "name",
    orderDir: first(params.dir) === "desc" ? "desc" : "asc",
  });
  if (parsed.success) return parsed.data;
  return { q: "", estado: null, tipo: null, giro: null, orderBy: "name", orderDir: "asc" };
}

export function parsePotencialesFilters(params: ClientesSearchParams): PotencialesFilters {
  const parsed = PotencialesFiltersSchema.safeParse({
    q: first(params.q)?.trim() ?? "",
    tipoProyecto: first(params.tipo) || null,
    estado: first(params.estado) || null,
  });
  return parsed.success ? parsed.data : { q: "", tipoProyecto: null, estado: null };
}

export function parseArchivadosFilters(params: ClientesSearchParams): ArchivadosFilters {
  const parsed = ArchivadosFiltersSchema.safeParse({
    q: first(params.q)?.trim() ?? "",
    giro: first(params.giro) || null,
  });
  return parsed.success ? parsed.data : { q: "", giro: null };
}

/**
 * Where `/personas/clientes` goes: `?contacto=<id>` opens that client's page,
 * anything else the list.
 */
export function personasClientesRedirect(params: ClientesSearchParams): string {
  const id = first(params.contacto)?.trim();
  return id ? clienteHref(id) : CLIENTES_HREF;
}
