import "server-only";

import { and, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { listPotenciales } from "@/lib/repositories/potenciales-repository";
import { clienteDocsLister } from "@/lib/clientes-v2/documentos-app";
import { assembleClienteFicha, CLIENTE_PROJECT_STATUSES, type ClienteProjectStatus } from "@/lib/clientes-v2/ficha";
import { db } from "@/lib/db/client";
import { clientNotes, contactPeople, contacts, projects, staff } from "@/lib/db/schema";
import { isAdministratorRole } from "@/lib/data/roles";
import { staffIdsWithPhoto } from "@/lib/repositories/people-repository";
import { canManageProspects, canSeeAdminData, resolveClientsCapabilities, resolveProjectsCapabilities } from "@/lib/auth/permissions";
import { escapeLike, pageOf, parseClientesCursor, toClienteRow, type ClienteDbRow } from "@/lib/clientes-v2/list";
import { countClientProjectsInProgress, listArchivados } from "@/lib/repositories/clientes-archive-repository";
import { listClientNotes } from "@/lib/repositories/client-notes-repository";
import { TIME_TRACKING_TIME_ZONE } from "@/lib/time-tracking/local-time";
import {
  CLIENTES_PAGE_SIZE,
  type ArchivadosFilters,
  type ArchivadosPageData,
  type ClienteArchivePreview,
  type ClienteFicha,
  type ClienteNotasData,
  type ClientesFilters,
  type ClientesPageData,
  type PotencialesFilters,
  type PotencialesPageData,
} from "@/lib/types/clientes-v2";

/**
 * Clientes v2 loaders (#1267): `(user, input) => data`, called by the
 * page-data actions in `lib/actions/page-data/clientes-v2-actions.ts` and by a
 * server prefetch under the same keys. Stubs: reads return safe empty defaults
 * and never throw; #1269 (list), #1271 (potenciales), #1272 (archivados),
 * #1274 (ficha) and #1276 (notas) own the bodies. The real ones re-check the
 * viewer's capability (`canManageProspects` for Potenciales).
 */

/**
 * `qk.clientes.list(f)`: counts, KPIs, giros and one page of Clientes activos
 * (#1269). Two statements: the counts, KPIs and giros in one, the rows (with
 * their project aggregates and latest project) in another. D2: a potencial is
 * a prospect project; D3: see `clienteEstado`; "Clientes activos" is every
 * client not archived. Archived clients never appear. `clients.canViewClients`,
 * else FORBIDDEN; without `canViewProjects` the latest project and the cover
 * are left out.
 */
export async function loadClientes(user: AuthenticatedUser, filters: ClientesFilters): Promise<ClientesPageData> {
  if (!resolveClientsCapabilities(user).canViewClients) throw new Error("FORBIDDEN");
  const canViewProjects = resolveProjectsCapabilities(user).canViewProjects;
  const offset = parseClientesCursor(filters.cursor);
  const q = filters.q.trim();

  const live = sql`c.type = 'cliente' and c.deleted_at is null and c.archived_at is null`;
  const [summary] = (await db.execute(sql`
    select
      (select count(*)::int from core.contacts c where ${live}) as activos,
      (select count(*)::int from core.contacts c
        where c.type = 'cliente' and c.deleted_at is null and c.archived_at is not null) as archivados,
      (select count(*)::int from core.projects p where p.status = 'prospecto' and p.deleted_at is null) as potenciales,
      (select count(*)::int from core.projects p
        where p.status = 'prospecto' and p.deleted_at is null and p.prospect_stage = 'propuesta_enviada') as en_propuesta,
      (select coalesce(array_agg(g order by g), '{}') from (
        select distinct btrim(c.industry) as g from core.contacts c
        where ${live} and btrim(coalesce(c.industry, '')) <> '') x) as giros
  `)) as unknown as { activos: number; archivados: number; potenciales: number; en_propuesta: number; giros: string[] }[];

  const where = [
    live,
    q ? sql`(c.name ilike ${`%${escapeLike(q)}%`} or c.legal_name ilike ${`%${escapeLike(q)}%`})` : undefined,
    filters.tipo ? sql`c.kind = ${filters.tipo}::core.contact_kind` : undefined,
    filters.giro ? sql`lower(btrim(c.industry)) = lower(btrim(${filters.giro}))` : undefined,
  ].filter((c): c is SQL => c !== undefined);
  const dir = filters.orderDir === "desc" ? sql.raw("desc") : sql.raw("asc");
  const order =
    filters.orderBy === "projects"
      ? sql`e.project_count ${dir}, lower(e.name) asc, e.id asc`
      : filters.orderBy === "since"
        ? sql`e.since ${dir}, lower(e.name) asc, e.id asc`
        : sql`lower(e.name) ${dir}, e.id asc`;

  const found = (await db.execute(sql`
    with live as (
      select c.id, c.name, c.legal_name, c.kind, c.industry, c.created_at,
        a.project_count, a.has_active, a.first_start,
        l.id as lp_id, l.name as lp_name, l.status as lp_status, l.cover_updated_at as lp_cover_updated_at,
        l.cover_drive_file_id as lp_cover_drive_file_id, l.photos_folder_id as lp_photos_folder_id
      from core.contacts c
      left join lateral (
        select count(*)::int as project_count, coalesce(bool_or(p.status = 'activo'), false) as has_active,
          min(p.start_date) as first_start
        from core.projects p
        where p.client_id = c.id and p.deleted_at is null and p.status <> 'prospecto'
      ) a on true
      left join lateral (
        select p.id, p.name, p.status, p.cover_updated_at, p.cover_drive_file_id, p.photos_folder_id
        from core.projects p
        where p.client_id = c.id and p.deleted_at is null and p.status <> 'prospecto'
        order by p.start_date desc nulls last, p.created_at desc, p.id desc
        limit 1
      ) l on true
      where ${sql.join(where, sql` and `)}
    ), e as (
      select live.*,
        case
          when live.project_count = 0 or live.lp_status is null then 'activo'
          when live.lp_status = 'activo' then 'en_curso'
          when live.has_active then 'activo'
          when live.lp_status = 'pausado' then 'en_pausa'
          else 'terminado'
        end as estado,
        coalesce(live.first_start, (live.created_at at time zone ${TIME_TRACKING_TIME_ZONE}::text)::date) as since
      from live
    )
    select * from e
    ${filters.estado ? sql`where e.estado = ${filters.estado}` : sql``}
    order by ${order}
    offset ${offset} limit ${CLIENTES_PAGE_SIZE + 1}
  `)) as unknown as ClienteDbRow[];

  const { page, nextCursor } = pageOf(found, offset);
  const activos = summary?.activos ?? 0;
  return {
    counts: { activos, potenciales: summary?.potenciales ?? 0, archivados: summary?.archivados ?? 0 },
    kpis: { total: activos, activos, potenciales: summary?.potenciales ?? 0, enPropuesta: summary?.en_propuesta ?? 0 },
    rows: page.map((r) => toClienteRow(r, canViewProjects)),
    giros: summary?.giros ?? [],
    nextCursor,
  };
}

/** `qk.clientes.potenciales(f)`: the rows and KPIs of Potenciales; nothing without `canManageProspects` (#1271). */
export async function loadPotenciales(user: AuthenticatedUser, filters: PotencialesFilters): Promise<PotencialesPageData> {
  if (!canManageProspects(user)) return { kpis: { total: 0, enCotizacion: 0, seguimiento: 0, sinActividad: 0 }, rows: [] };
  return listPotenciales(filters);
}

/** `qk.clientes.archivados(f)`: the archived clients (#1272). */
export async function loadArchivados(user: AuthenticatedUser, filters: ArchivadosFilters): Promise<ArchivadosPageData> {
  if (!resolveClientsCapabilities(user).canViewClients) return { rows: [], giros: [] };
  // Which projects a client has is admin-only data (BE §12, B2); the count is not.
  return listArchivados(filters, canSeeAdminData(user));
}

/** `qk.clientes.archivePreview(id)`: how many projects en curso the client has, for the archive confirmation (#1272). */
export async function loadClienteArchivePreview(user: AuthenticatedUser, input: { id: string }): Promise<ClienteArchivePreview> {
  if (!resolveClientsCapabilities(user).canViewClients) return { inProgress: 0 };
  return { inProgress: (await countClientProjectsInProgress(input.id)) ?? 0 };
}

/**
 * `qk.clientes.ficha(id)`: the client page (#1274). Four statements (client,
 * contactos, proyectos, latest 3 notas with the total) plus one for the
 * authors' photos, and the Drive listing of the projects' "02 Cliente"
 * folders, cached 5 minutes. Null when the client does not exist, is not a
 * cliente or the viewer cannot see clients.
 */
export async function loadClienteFicha(user: AuthenticatedUser, input: { id: string }): Promise<ClienteFicha | null> {
  const caps = resolveClientsCapabilities(user);
  if (!caps.canViewClients) return null;

  const [contact] = await db
    .select({
      id: contacts.id,
      name: contacts.name,
      kind: contacts.kind,
      email: contacts.email,
      phone: contacts.phone,
      website: contacts.website,
      location: contacts.location,
      acquisitionChannel: contacts.acquisitionChannel,
      legalName: contacts.legalName,
      industry: contacts.industry,
      archivedAt: contacts.archivedAt,
      createdAt: contacts.createdAt,
    })
    .from(contacts)
    .where(and(eq(contacts.id, input.id), eq(contacts.type, "cliente"), isNull(contacts.deletedAt)))
    .limit(1);
  if (!contact) return null;

  const [people, projectRows, noteRows] = await Promise.all([
    db
      .select({
        id: contactPeople.id,
        name: contactPeople.name,
        role: contactPeople.role,
        phone: contactPeople.phone,
        email: contactPeople.email,
        isPrimary: contactPeople.isPrimary,
        sortOrder: contactPeople.sortOrder,
      })
      .from(contactPeople)
      .where(eq(contactPeople.contactId, contact.id)),
    db
      .select({
        id: projects.id,
        name: projects.name,
        status: projects.status,
        scope: projects.scope,
        surfaceM2: projects.surfaceM2,
        startDate: projects.startDate,
        endDate: projects.endDate,
        closedAt: projects.closedAt,
        createdAt: projects.createdAt,
        coverDriveFileId: projects.coverDriveFileId,
        coverUpdatedAt: projects.coverUpdatedAt,
        photosFolderId: projects.photosFolderId,
        driveClientFolderId: projects.driveClientFolderId,
      })
      .from(projects)
      .where(
        and(
          eq(projects.clientId, contact.id),
          isNull(projects.deletedAt),
          inArray(projects.status, [...CLIENTE_PROJECT_STATUSES]),
        ),
      ),
    db
      .select({
        id: clientNotes.id,
        authorId: clientNotes.authorId,
        authorName: staff.name,
        body: clientNotes.body,
        createdAt: clientNotes.createdAt,
        total: sql<number>`(count(*) over())::int`,
      })
      .from(clientNotes)
      .leftJoin(staff, eq(staff.id, clientNotes.authorId))
      .where(and(eq(clientNotes.contactId, contact.id), isNull(clientNotes.deletedAt)))
      .orderBy(desc(clientNotes.createdAt), desc(clientNotes.id))
      .limit(3),
  ]);

  const authorIds = [...new Set(noteRows.flatMap((n) => (n.authorId ? [n.authorId] : [])))];
  const [withPhoto, documents] = await Promise.all([
    staffIdsWithPhoto(authorIds),
    clienteDocsLister
      .list(projectRows.map((p) => ({ id: p.id, name: p.name, clientFolderId: p.driveClientFolderId })))
      .catch(() => null),
  ]);

  // A page past the last note has no rows and so no total; the first page always has it.
  const notesTotal = noteRows[0]?.total ?? 0;
  return assembleClienteFicha({
    contact,
    people,
    projects: projectRows.map((p) => ({ ...p, status: p.status as ClienteProjectStatus })),
    notes: noteRows.map((n) => ({ ...n, hasAuthorPhoto: n.authorId ? withPhoto.has(n.authorId) : false })),
    notesTotal,
    documents,
    viewer: { staffId: user.member.id, isAdmin: isAdministratorRole(user.access) },
    can: { edit: caps.canEditClient, archive: caps.canEditClient, delete: caps.canDeleteClient },
    now: new Date(),
  });
}

/** `qk.clientes.notas(id)`: every note of a client, newest first (#1276). */
export async function loadClienteNotas(user: AuthenticatedUser, input: { id: string }): Promise<ClienteNotasData> {
  if (!resolveClientsCapabilities(user).canViewClients) return { notes: [] };
  return { notes: await listClientNotes(input.id, { id: user.member.id, isAdmin: canSeeAdminData(user) }) };
}
