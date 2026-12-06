import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { contacts, projects } from "@/lib/db/schema";
import { FLOW_ERROR, flowError } from "@/lib/project-flow/errors";
import { projectCoverUrl } from "@/lib/proyectos-v2/cover-url";
import { recordChange } from "@/lib/repositories/history-repository";
import type { ArchivadoRow, ArchivadosFilters, ArchivadosPageData } from "@/lib/types/clientes-v2";

/**
 * Archived clients (Clientes v2, plan D4, #1272). Archiving sets `archived_at`
 * and `archived_by` on the `contacts` row and nothing else: restoring clears
 * them, so the client comes back exactly as it was. Its projects are never
 * touched. Every change is a `history_events` row (entity `contact`, field
 * `archived`). Errors: NOT_FOUND.
 */

const liveClient = sql`${contacts.type} = 'cliente' and ${contacts.deletedAt} is null`;
const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Projects that count for a client: not deleted and not a prospect. */
const COUNTED_PROJECT = sql`p.deleted_at is null and p.status <> 'prospecto'`;

async function setArchived(id: string, archive: boolean, actorId: string): Promise<{ id: string }> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(contacts)
      .set(archive ? { archivedAt: new Date(), archivedBy: actorId } : { archivedAt: null, archivedBy: null })
      .where(
        and(
          eq(contacts.id, id),
          eq(contacts.type, "cliente"),
          isNull(contacts.deletedAt),
          archive ? isNull(contacts.archivedAt) : isNotNull(contacts.archivedAt),
        ),
      )
      .returning({ id: contacts.id });
    if (row) {
      await recordChange(
        { entity: "contact", entityId: id, actorId, field: "archived", before: !archive, after: archive },
        tx,
      );
      return row;
    }
    // Already in the wanted state is a success; a missing client is not.
    const [existing] = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.id, id), eq(contacts.type, "cliente"), isNull(contacts.deletedAt)));
    if (!existing) throw flowError(FLOW_ERROR.NOT_FOUND, "cliente");
    return existing;
  });
}

/** Sets `archived_at` and `archived_by`; archiving an archived client changes nothing. */
export function archiveClient(id: string, actorId: string): Promise<{ id: string }> {
  return setArchived(id, true, actorId);
}

/** Clears `archived_at` and `archived_by`. */
export function restoreClient(id: string, actorId: string): Promise<{ id: string }> {
  return setArchived(id, false, actorId);
}

/** How many projects en curso a client has, for the archive confirmation. Null when the client does not exist. */
export async function countClientProjectsInProgress(id: string): Promise<number | null> {
  const [client] = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.id, id), eq(contacts.type, "cliente"), isNull(contacts.deletedAt)));
  if (!client) return null;
  const [row] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(projects)
    .where(and(eq(projects.clientId, id), isNull(projects.deletedAt), eq(projects.status, "activo")));
  return Number(row?.total ?? 0);
}

type RawRow = {
  id: string;
  name: string;
  legal_name: string | null;
  industry: string | null;
  archived_at: string;
  project_count: number;
  last_project_id: string | null;
  last_project_name: string | null;
  has_cover: boolean | null;
  cover_updated_at: string | null;
};

const iso = (column: ReturnType<typeof sql>) =>
  sql`to_char(${column} at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/**
 * `qk.clientes.archivados(f)`: the archived clients, most recently archived
 * first, and the giros to filter by. Two statements. `showProjects` false
 * (the viewer cannot see which projects a client has, BE §12 B2) leaves the
 * last project out; the count stays.
 */
export async function listArchivados(filters: ArchivadosFilters, showProjects: boolean): Promise<ArchivadosPageData> {
  const q = filters.q.trim();
  const like = `%${escapeLike(q)}%`;
  const rows = await db.execute<RawRow>(sql`
    select
      ${contacts.id} as id,
      ${contacts.name} as name,
      ${contacts.legalName} as legal_name,
      ${contacts.industry} as industry,
      ${iso(sql`${contacts.archivedAt}`)} as archived_at,
      (select count(*)::int from ${projects} p where p.client_id = ${contacts.id} and ${COUNTED_PROJECT}) as project_count,
      lp.id as last_project_id,
      lp.name as last_project_name,
      (lp.cover_drive_file_id is not null or lp.photos_folder_id is not null) as has_cover,
      ${iso(sql`lp.cover_updated_at`)} as cover_updated_at
    from ${contacts}
    left join lateral (
      select p.id, p.name, p.cover_drive_file_id, p.photos_folder_id, p.cover_updated_at
      from ${projects} p
      where p.client_id = ${contacts.id} and ${COUNTED_PROJECT} and ${showProjects ? sql`true` : sql`false`}
      order by coalesce(p.start_date::timestamptz, p.created_at) desc, p.created_at desc
      limit 1
    ) lp on true
    where ${liveClient} and ${contacts.archivedAt} is not null
      ${filters.giro ? sql`and ${contacts.industry} = ${filters.giro}` : sql``}
      ${q ? sql`and (${contacts.name} ilike ${like} or ${contacts.legalName} ilike ${like})` : sql``}
    order by ${contacts.archivedAt} desc, ${contacts.name} asc
  `);
  const giros = await db.execute<{ industry: string }>(sql`
    select distinct ${contacts.industry} as industry
    from ${contacts}
    where ${liveClient} and ${contacts.archivedAt} is not null and ${contacts.industry} is not null
    order by 1
  `);
  return {
    rows: Array.from(rows, toRow),
    giros: Array.from(giros, (g) => g.industry),
  };
}

function toRow(r: RawRow): ArchivadoRow {
  return {
    id: r.id,
    name: r.name,
    legalName: r.legal_name,
    industry: r.industry,
    projectCount: Number(r.project_count),
    lastProject: r.last_project_id && r.last_project_name ? { id: r.last_project_id, name: r.last_project_name } : null,
    archivedAt: r.archived_at,
    coverUrl: r.last_project_id && r.has_cover ? projectCoverUrl(r.last_project_id, r.cover_updated_at, 128) : null,
  };
}
