/**
 * Pure helpers of the Archivados section and the archive confirmation (#1272,
 * D4). Client-safe.
 */
import type { ArchivadosFilters, ArchivadosPageData } from "@/lib/types/clientes-v2";

export const ARCHIVADOS_NOTE =
  "Base de datos de clientes archivados. Conservan sus datos y proyectos; restaura un cliente para que vuelva a la lista de clientes.";
export const ARCHIVADOS_EMPTY = "No hay clientes archivados";
export const ARCHIVADOS_EMPTY_HINT = "Archiva un cliente desde su fila o su página y quedará aquí.";
export const ARCHIVADOS_NO_MATCH = "Ningún cliente archivado coincide con la búsqueda";
export const ARCHIVADOS_ALL_GIROS = "Todos los giros";

/** The question of the archive confirmation. */
export const archiveTitle = (name: string): string => `¿Archivar a «${name}»?`;

/** The body of the archive confirmation; names how many projects en curso the client has. */
export function archiveDescription(inProgress: number): string {
  const base = "Saldrá de la lista de clientes, de los totales y de los selectores. Podrás restaurarlo desde Archivados.";
  if (inProgress <= 0) return base;
  const projects = inProgress === 1 ? "1 proyecto en curso" : `${inProgress} proyectos en curso`;
  return `Tiene ${projects}. ${inProgress === 1 ? "Seguirá" : "Seguirán"} igual: archivar al cliente no cambia sus proyectos. ${base}`;
}

/** `?q=&giro=` of the section, left out when empty; other params stay. */
export function archivadosSearch(filters: ArchivadosFilters, current: URLSearchParams): string {
  const next = new URLSearchParams(current);
  const q = filters.q.trim();
  if (q) next.set("q", q);
  else next.delete("q");
  if (filters.giro) next.set("giro", filters.giro);
  else next.delete("giro");
  return next.toString();
}

/** Takes a client out of an Archivados page (the optimistic restore). */
export function withoutArchivado(data: ArchivadosPageData, id: string): ArchivadosPageData {
  return { ...data, rows: data.rows.filter((row) => row.id !== id) };
}
