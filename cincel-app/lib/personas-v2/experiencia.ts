/**
 * Pure rules of "Proyectos realizados en Cincel" (#1284): the role of a person
 * on a project, the newest-first order and the item of the timeline. No
 * database and no `server-only`, so the loader, the card and the tests share them.
 */
import { hasProjectCover } from "@/lib/clientes-v2/ficha";
import { projectCoverUrl } from "@/lib/proyectos-v2/cover-url";
import type { PersonaExperienciaData, PersonaExperienciaItem, PersonaProjectRole } from "@/lib/types/talentos-v2";

/** Projects that count in the timeline: prospects and cancelled ones do not. */
export const EXPERIENCIA_STATUSES = ["activo", "pausado", "completado"] as const;

/** Projects the timeline shows before "Ver todos los proyectos". */
export const EXPERIENCIA_PREVIEW = 4;

/** Upper bound of the projects sent for the full list. */
export const EXPERIENCIA_MAX = 200;

export const EXPERIENCIA_STATUS_LABEL: Record<PersonaExperienciaItem["status"], string> = {
  activo: "En obra",
  pausado: "En pausa",
  completado: "Terminado",
  cancelado: "Cancelado",
};

export type ExperienciaProjectRow = {
  id: string;
  name: string;
  status: PersonaExperienciaItem["status"];
  startDate: string | null;
  endDate: string | null;
  createdAt: Date | string;
  managerId: string | null;
  coordinatorId: string | null;
  coverDriveFileId: string | null;
  coverUpdatedAt: Date | string | null;
  photosFolderId: string | null;
};

/** Responsable wins over coordinador, which wins over miembro. */
export function roleOnProject(staffId: string, row: Pick<ExperienciaProjectRow, "managerId" | "coordinatorId">): PersonaProjectRole {
  if (row.managerId === staffId) return "responsable";
  if (row.coordinatorId === staffId) return "coordinador";
  return "miembro";
}

function sortKey(row: ExperienciaProjectRow): string {
  if (row.startDate) return row.startDate;
  const created = new Date(row.createdAt);
  return Number.isNaN(created.getTime()) ? "" : created.toISOString().slice(0, 10);
}

/** Newest first by start date (creation date without one); the id breaks ties so the order is stable. */
export function sortExperiencia<T extends ExperienciaProjectRow>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    const byDate = sortKey(b).localeCompare(sortKey(a));
    return byDate !== 0 ? byDate : a.id.localeCompare(b.id);
  });
}

export function toExperienciaItem(staffId: string, row: ExperienciaProjectRow): PersonaExperienciaItem {
  return {
    projectId: row.id,
    name: row.name,
    coverUrl: hasProjectCover(row) ? projectCoverUrl(row.id, row.coverUpdatedAt, 128) : null,
    role: roleOnProject(staffId, row),
    startDate: row.startDate,
    endDate: row.endDate,
    status: row.status,
  };
}

/** `total` counts every project of the person, `items` at most `EXPERIENCIA_MAX` of them. */
export function buildExperiencia(staffId: string, rows: readonly ExperienciaProjectRow[], total?: number): PersonaExperienciaData {
  const items = sortExperiencia(rows)
    .slice(0, EXPERIENCIA_MAX)
    .map((row) => toExperienciaItem(staffId, row));
  return { items, total: Math.max(total ?? items.length, items.length) };
}
