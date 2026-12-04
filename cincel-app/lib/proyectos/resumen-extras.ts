/**
 * Pure builders of the Resumen v2 data (#1212, plan P10 and P11): the
 * "Información general" facts, the team load level and the lines of
 * "Actividad reciente". Client-safe; the loaders in `project-resumen.ts` and
 * `resumen-extras-db.ts` read the rows and hand them here.
 */
import type { ProjectDetail } from "@/lib/types/core";
import type { ActivityEntry, ProjectInfo, TeamLoadLevel } from "@/lib/types/proyectos-v2";
import { historyFieldLabel, historyValueText, visibleHistoryIndexes } from "@/lib/history/format";

/** Team load thresholds (P10): Baja under 60 %, Media 60 to 90 %, Alta over 90 %. */
export const TEAM_LOAD_MEDIA_FROM_PCT = 60;
export const TEAM_LOAD_ALTA_OVER_PCT = 90;

/** Largest text of one activity line. */
const ACTIVITY_TEXT_MAX = 140;

/** How many lines "Actividad reciente" shows. */
export const ACTIVITY_LIMIT = 3;
/** Rows read so that dropped entries (empty changes, creation siblings) still leave a full feed. */
export const ACTIVITY_FETCH = 30;

/** The level of a load percentage. */
export function loadLevelOfPct(pct: number): TeamLoadLevel {
  if (pct > TEAM_LOAD_ALTA_OVER_PCT) return "alta";
  if (pct >= TEAM_LOAD_MEDIA_FROM_PCT) return "media";
  return "baja";
}

/**
 * The team's load level: open tasks of the members that have a capacity over
 * the sum of their capacities. Null (the badge is hidden) when no member has a
 * capacity (ADR 0006).
 */
export function teamLoadLevel(
  load: Record<string, { openTotal: number; capacity: number }>,
): TeamLoadLevel | null {
  let open = 0;
  let capacity = 0;
  for (const member of Object.values(load)) {
    if (!(member.capacity > 0)) continue;
    open += member.openTotal;
    capacity += member.capacity;
  }
  if (capacity <= 0) return null;
  return loadLevelOfPct((open / capacity) * 100);
}

function numberOrNull(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** "Información general" from the project the shell already read: no extra round trip. */
export function projectInfoOf(project: ProjectDetail): ProjectInfo {
  return {
    projectKind: project.projectKind ?? null,
    projectType: project.projectType,
    surfaceM2: numberOrNull(project.surfaceM2),
    scope: project.scope ?? null,
    description: project.description ?? null,
    addressStreet: project.addressStreet,
    addressCity: project.addressCity,
    addressState: project.addressState,
    startDate: project.startDate,
    endDate: project.endDate,
    managerName: project.manager?.name ?? null,
  };
}

/** One row of the primary-contact read: the client's people (primary first) with the company's own details. */
export type ClientContactRow = {
  clientId: string;
  clientName: string;
  clientEmail: string | null;
  clientPhone: string | null;
  personName: string | null;
  personEmail: string | null;
  personPhone: string | null;
};

/** The Cliente card from the first row (the primary person, else the first one, else the company itself). */
export function clientCardOf(rows: readonly ClientContactRow[]): {
  clientId: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
} | null {
  const row = rows[0];
  if (!row) return null;
  return {
    clientId: row.clientId,
    name: row.clientName,
    contactName: row.personName,
    email: row.personEmail ?? row.clientEmail,
    phone: row.personPhone ?? row.clientPhone,
  };
}

/** What the activity read selects for one `history_events` row. */
export type ActivityRow = {
  id: string;
  at: Date;
  entity: "project" | "task";
  entityId: string;
  kind: "comentario" | "cambio";
  field: string | null;
  before: string | null;
  after: string | null;
  comment: string | null;
  actorName: string | null;
  taskTitle: string | null;
  /** Name of the custom status the task moved to (`customStatusId` changes). */
  statusName: string | null;
  /** Whether that custom status closes a task. */
  statusCloses: boolean | null;
};

function clip(text: string): string {
  return text.length > ACTIVITY_TEXT_MAX ? `${text.slice(0, ACTIVITY_TEXT_MAX - 1)}…` : text;
}

function taskText(row: ActivityRow): string {
  const title = row.taskTitle ? `«${row.taskTitle}»` : "una tarea";
  if (row.kind === "comentario") return `Comentó en ${title}`;
  if (row.field === "customStatusId") {
    if (!row.statusName) return `Cambió el estado de ${title}`;
    return row.statusCloses ? `Completó ${title}` : `Pasó ${title} a ${row.statusName}`;
  }
  if (row.after === "completado") return `Completó ${title}`;
  return `Pasó ${title} a ${historyValueText("status", row.after)}`;
}

function projectText(row: ActivityRow): string {
  if (row.kind === "comentario") return `Comentó: ${row.comment ?? ""}`.trim();
  if (row.field === "created") return "Creó el proyecto";
  if (row.field === "archivo") return `Subió el archivo ${row.after ?? ""}`.trim();
  const label = historyFieldLabel(row.field);
  // Ids and lists have no readable value here: the line only says what changed.
  if (!row.field || row.field.endsWith("Id") || row.field.endsWith("Ids")) return `Cambió ${label} del proyecto`;
  return `Cambió ${label} del proyecto: ${historyValueText(row.field, row.before)} → ${historyValueText(row.field, row.after)}`;
}

/** The newest lines of "Actividad reciente" (P11), already newest first from the read. */
export function activityEntriesOf(rows: readonly ActivityRow[], projectId: string): ActivityEntry[] {
  const shown = visibleHistoryIndexes(
    rows.map((r) => ({ entity: r.entity, entityId: r.entityId, kind: r.kind, field: r.field, at: r.at.getTime(), before: r.before, after: r.after })),
  ).map((i) => rows[i]);
  return shown.slice(0, ACTIVITY_LIMIT).map((row) => {
    const isTask = row.entity === "task";
    return {
      id: row.id,
      at: row.at.toISOString(),
      actorName: row.actorName,
      text: clip(isTask ? taskText(row) : projectText(row)),
      kind: isTask ? "tarea" : row.field === "archivo" ? "archivo" : "proyecto",
      href: isTask ? `/tareas?tarea=${encodeURIComponent(row.entityId)}` : `/proyectos/${encodeURIComponent(projectId)}`,
    };
  });
}
