/**
 * Pure helpers of the Clientes list read (#1269): estado (D3), cursor paging,
 * LIKE escaping and the mapping of a database row to a table row.
 */

import { projectCoverUrl } from "@/lib/proyectos-v2/cover-url";
import { CLIENTES_PAGE_SIZE, type ClienteEstado, type ClienteKind, type ClienteRow } from "@/lib/types/clientes-v2";

/** One row of the list statement, as the driver returns it. */
export type ClienteDbRow = {
  id: string;
  name: string;
  legal_name: string | null;
  kind: ClienteKind;
  industry: string | null;
  project_count: number;
  estado: ClienteEstado;
  since: string | Date;
  lp_id: string | null;
  lp_name: string | null;
  lp_cover_updated_at: Date | string | null;
  lp_cover_drive_file_id: string | null;
  lp_photos_folder_id: string | null;
};

/** D3: en curso when the latest project is en curso; activo with no projects or another one en curso; else the latest project's state. */
export function clienteEstado(input: {
  projectCount: number;
  latestStatus: "activo" | "pausado" | "completado" | "cancelado" | null;
  hasActiveProject: boolean;
}): ClienteEstado {
  if (input.projectCount === 0 || input.latestStatus === null) return "activo";
  if (input.latestStatus === "activo") return "en_curso";
  if (input.hasActiveProject) return "activo";
  if (input.latestStatus === "pausado") return "en_pausa";
  return "terminado";
}

export function encodeClientesCursor(offset: number): string {
  return `o${offset}`;
}

/** The offset a cursor stands for; 0 for a missing or malformed one. */
export function parseClientesCursor(cursor: string | null | undefined): number {
  const match = cursor ? /^o(\d{1,9})$/.exec(cursor) : null;
  return match ? Number(match[1]) : 0;
}

/** Rows were read with one more than the page size: that extra row only says there is a next page. */
export function pageOf<T>(rows: readonly T[], offset: number): { page: T[]; nextCursor: string | null } {
  const hasMore = rows.length > CLIENTES_PAGE_SIZE;
  return {
    page: rows.slice(0, CLIENTES_PAGE_SIZE),
    nextCursor: hasMore ? encodeClientesCursor(offset + CLIENTES_PAGE_SIZE) : null,
  };
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function isoDate(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

export function toClienteRow(row: ClienteDbRow, canViewProjects: boolean): ClienteRow {
  const showProject = canViewProjects && row.lp_id !== null;
  return {
    id: row.id,
    name: row.name,
    legalName: row.legal_name,
    kind: row.kind,
    industry: row.industry,
    projectCount: row.project_count,
    lastProject: showProject ? { id: row.lp_id as string, name: row.lp_name ?? "" } : null,
    estado: row.estado,
    relationSince: isoDate(row.since),
    coverUrl: showProject && row.lp_cover_updated_at ? projectCoverUrl(row.lp_id as string, row.lp_cover_updated_at, 128) : null,
  };
}
