import "server-only";

import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { contactPeople, contacts, driveFiles, historyEvents, projects, staff, taskStatuses, tasks } from "@/lib/db/schema";
import {
  ACTIVITY_FETCH,
  activityEntriesOf,
  clientCardOf,
  type ActivityRow,
  type ClientContactRow,
} from "@/lib/proyectos/resumen-extras";
import { obraPhotoUrl } from "@/lib/proyectos-v2/obra-photo-url";
import type { ActivityEntry, ObraPhoto, ProjectClientCard, ProyectoFotosData } from "@/lib/types/proyectos-v2";

/** How many Fotos de obra the Resumen card shows. */
export const OBRA_PHOTOS_SHOWN = 5;

/**
 * The Cliente card: the project's client with its primary contact, else its
 * first person, else the company's own email and phone. One statement; none
 * without a client. The caller decides who may see it (`canSeeClientContacts`).
 */
export async function loadProjectClientCard(projectId: string): Promise<ProjectClientCard | null> {
  const rows: ClientContactRow[] = await db
    .select({
      clientId: contacts.id,
      clientName: contacts.name,
      clientEmail: contacts.email,
      clientPhone: contacts.phone,
      personName: contactPeople.name,
      personEmail: contactPeople.email,
      personPhone: contactPeople.phone,
    })
    .from(projects)
    .innerJoin(contacts, eq(contacts.id, projects.clientId))
    .leftJoin(contactPeople, eq(contactPeople.contactId, contacts.id))
    .where(and(eq(projects.id, projectId), isNull(projects.deletedAt), isNull(contacts.deletedAt)))
    .orderBy(desc(contactPeople.isPrimary), asc(contactPeople.sortOrder), asc(contactPeople.createdAt))
    .limit(1);
  return clientCardOf(rows);
}

/**
 * Actividad reciente (P11): the project's own events, its tasks' status
 * changes and completions, and Drive uploads (`archivo`), newest 3, in one
 * statement over `(entity, entity_id, event_at)`. Task events only with
 * `includeTasks` (`canViewActivities`); admin tasks only with `includeAdmin`.
 */
export async function loadProjectActivity(
  projectId: string,
  opts: { includeTasks: boolean; includeAdmin: boolean },
): Promise<ActivityEntry[]> {
  const own = and(eq(historyEvents.entity, "project"), eq(historyEvents.entityId, projectId));
  const taskEvents = and(
    eq(historyEvents.entity, "task"),
    eq(tasks.projectId, projectId),
    isNull(tasks.deletedAt),
    inArray(historyEvents.field, ["status", "customStatusId"]),
    opts.includeAdmin ? undefined : ne(tasks.kind, "admin"),
  );
  const rows = await db
    .select({
      id: historyEvents.id,
      at: historyEvents.eventAt,
      entity: historyEvents.entity,
      entityId: historyEvents.entityId,
      kind: historyEvents.kind,
      field: historyEvents.field,
      before: historyEvents.beforeValue,
      after: historyEvents.afterValue,
      comment: historyEvents.comment,
      actorName: staff.name,
      taskTitle: tasks.title,
      statusName: taskStatuses.name,
      statusCloses: taskStatuses.closes,
    })
    .from(historyEvents)
    .leftJoin(staff, eq(staff.id, historyEvents.actorId))
    .leftJoin(tasks, and(eq(historyEvents.entity, "task"), eq(tasks.id, historyEvents.entityId)))
    .leftJoin(
      taskStatuses,
      and(eq(historyEvents.field, "customStatusId"), sql`${taskStatuses.id}::text = ${historyEvents.afterValue}`),
    )
    .where(opts.includeTasks ? or(own, taskEvents) : own)
    .orderBy(desc(historyEvents.eventAt))
    .limit(ACTIVITY_FETCH);
  return activityEntriesOf(
    rows.filter((row): row is typeof row & { entity: "project" | "task" } => row.entity === "project" || row.entity === "task") as ActivityRow[],
    projectId,
  );
}

/**
 * Fotos de obra: the latest `OBRA_PHOTOS_SHOWN` images cached in `drive_files`
 * under the project's "Fotos de obra" folder, with the set cover. One
 * statement and no Drive call. An unknown or deleted project answers nothing.
 */
export async function loadObraPhotos(projectId: string): Promise<ProyectoFotosData> {
  const rows = await db
    .select({
      coverDriveFileId: projects.coverDriveFileId,
      photoId: driveFiles.id,
      googleFileId: driveFiles.googleFileId,
      fileName: driveFiles.fileName,
      takenAt: sql<Date | null>`coalesce(${driveFiles.driveCreatedAt}, ${driveFiles.createdAt})`,
      coverUpdatedAt: projects.coverUpdatedAt,
    })
    .from(projects)
    .leftJoin(
      driveFiles,
      and(eq(driveFiles.parentFolderId, projects.photosFolderId), sql`${driveFiles.mimeType} like 'image/%'`),
    )
    .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
    .orderBy(sql`coalesce(${driveFiles.driveCreatedAt}, ${driveFiles.createdAt}) desc nulls last`)
    .limit(OBRA_PHOTOS_SHOWN);
  const coverDriveFileId = rows[0]?.coverDriveFileId ?? null;
  const photos: ObraPhoto[] = rows
    .filter((row) => row.photoId !== null && row.googleFileId !== null)
    .map((row) => ({
      driveFileId: row.googleFileId!,
      name: row.fileName ?? "Foto de obra",
      url: obraPhotoUrl(projectId, row.photoId!, row.coverUpdatedAt),
      takenAt: row.takenAt ? new Date(row.takenAt).toISOString() : null,
      isCover: coverDriveFileId !== null && row.googleFileId === coverDriveFileId,
    }));
  return { photos, coverDriveFileId };
}
