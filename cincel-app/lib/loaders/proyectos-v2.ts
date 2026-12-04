import "server-only";

import { and, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { canManageProspects, canSeeAdminData, resolveProjectsCapabilities } from "@/lib/auth/permissions";
import { scheduleToday } from "@/lib/cronograma/today";
import { db } from "@/lib/db/client";
import { contacts, projects, staff } from "@/lib/db/schema";
import { loadObraPhotos } from "@/lib/proyectos/resumen-extras-db";
import { projectCoverUrl } from "@/lib/proyectos-v2/cover-url";
import { todayInAppTimeZone } from "@/lib/project-flow/admin-tasks";
import { listProspects } from "@/lib/repositories/prospects-repository";
import {
  TERMINADOS_PAGE_SIZE,
  type PortfolioTrend,
  type ProspectosFilters,
  type ProspectosPageData,
  type ProyectoFotosData,
  type SectionCounts,
  type TerminadosFilters,
  type TerminadosPageData,
  type TerminadoRow,
} from "@/lib/types/proyectos-v2";

/**
 * Proyectos v2 loaders (#1197): `(user, input) => data`, called by the
 * page-data actions in `lib/actions/page-data/proyectos-v2-actions.ts` and by
 * a server prefetch under the same keys. Stubs: reads return safe empty
 * defaults and never throw; Phases 3 to 5 own the bodies. The real loaders
 * re-check `canViewProjects` (and `canManageProspects` for Prospectos).
 */

const EMPTY_COUNTS: SectionCounts = { prospectos: 0, en_proceso: 0, terminados: 0, en_pausa: 0, total: 0 };

/**
 * `qk.proyectos.counts()`: the count of each section tab (#1206), one
 * `count(*) filter` statement. The prospect count is read only with
 * `canManageProspects` (otherwise 0 and the statement does not even select
 * it); nothing without `canViewProjects`. `en_proceso` is `activo`, `en_pausa`
 * is `pausado`, `terminados` is `completado`.
 */
export async function loadProyectosCounts(user: AuthenticatedUser): Promise<SectionCounts> {
  if (!resolveProjectsCapabilities(user).canViewProjects) return EMPTY_COUNTS;
  const withProspects = canManageProspects(user);
  const [row] = await db
    .select({
      prospectos: withProspects
        ? sql<number>`(count(*) filter (where ${projects.status} = 'prospecto'))::int`
        : sql<number>`0::int`,
      enProceso: sql<number>`(count(*) filter (where ${projects.status} = 'activo'))::int`,
      terminados: sql<number>`(count(*) filter (where ${projects.status} = 'completado'))::int`,
      enPausa: sql<number>`(count(*) filter (where ${projects.status} = 'pausado'))::int`,
    })
    .from(projects)
    .where(isNull(projects.deletedAt));
  const enProceso = row?.enProceso ?? 0;
  const enPausa = row?.enPausa ?? 0;
  const terminados = row?.terminados ?? 0;
  return {
    prospectos: row?.prospectos ?? 0,
    en_proceso: enProceso,
    terminados,
    en_pausa: enPausa,
    total: enProceso + enPausa + terminados,
  };
}

const EMPTY_TREND: PortfolioTrend = { unit: "pct", total: null, changePct: null, points: [], from: null, to: null };

/** Months in the trend card. */
const TREND_MONTHS = 6;

/**
 * `qk.proyectos.trend()`: the average progress of the active projects at each
 * of the last 6 month-ends (the current month ends today), from the latest
 * snapshot of each project on or before that day, and the change in
 * percentage points against the previous point (#1206). One statement.
 * Nothing without `canViewProjects`.
 */
export async function loadPortfolioTrend(user: AuthenticatedUser, now: Date = new Date()): Promise<PortfolioTrend> {
  if (!resolveProjectsCapabilities(user).canViewProjects) return EMPTY_TREND;
  const today = scheduleToday(now);
  const rows = await db.execute<{ on: string; value: string | number | null }>(sql`
    with t as (select ${today}::date as today),
    m as (
      select least(
        (date_trunc('month', t.today) + make_interval(months => k + 1) - interval '1 day')::date,
        t.today
      ) as on_date
      from t, generate_series(${-(TREND_MONTHS - 1)}::int, 0) as k
    )
    select m.on_date::text as "on", round(avg(s.progress_pct), 1) as value
    from m
    left join lateral (
      select distinct on (ps.project_id) ps.progress_pct
      from core.project_progress_snapshots ps
      join core.projects p on p.id = ps.project_id
      where p.deleted_at is null and p.status = 'activo' and ps.taken_on <= m.on_date
      order by ps.project_id, ps.taken_on desc
    ) s on true
    group by m.on_date
    order by m.on_date
  `);
  const points = [...rows].filter((r) => r.value !== null).map((r) => ({ on: r.on, value: Number(r.value) }));
  if (points.length === 0) return EMPTY_TREND;
  const last = points[points.length - 1];
  const previous = points.length > 1 ? points[points.length - 2] : null;
  return {
    unit: "pct",
    total: last.value,
    changePct: previous ? Math.round((last.value - previous.value) * 10) / 10 : null,
    points,
    from: points[0].on,
    to: last.on,
  };
}

/** `qk.proyectos.prospectos(f)`: the rows and KPIs of Prospectos; nothing without `canManageProspects` (#1210). */
export async function loadProspectos(user: AuthenticatedUser, filters: ProspectosFilters): Promise<ProspectosPageData> {
  if (!canManageProspects(user)) {
    return {
      rows: [],
      kpis: {
        count: 0,
        potentialValueMxn: 0,
        byStage: { en_revision: 0, propuesta_enviada: 0, seguimiento: 0 },
        followUpsDue: 0,
        weeklyValueMxn: [],
      },
    };
  }
  // Two statements: the rows with their latest activity (lateral join) and the KPIs with the weekly series.
  return listProspects(filters, todayInAppTimeZone());
}

/**
 * `qk.proyectos.terminados(f)`: `completado` projects (and `cancelado` with
 * `incluirCancelados`), newest closed first, 50 per page after `cursor` (#1206).
 * The cursor is `<sort key>|<id>`, the sort key being `coalesce(closed_at,
 * updated_at)` as text so no precision is lost. The client's name is read for
 * administrators only. Nothing without `canViewProjects`.
 */
export async function loadTerminados(user: AuthenticatedUser, filters: TerminadosFilters): Promise<TerminadosPageData> {
  if (!resolveProjectsCapabilities(user).canViewProjects) {
    return { rows: [], kpis: { total: 0, thisYear: 0, onTime: 0, late: 0 }, nextCursor: null };
  }
  const isAdmin = canSeeAdminData(user);
  const sortKey = sql`coalesce(${projects.closedAt}, ${projects.updatedAt})`;
  const cursor = parseTerminadosCursor(filters.cursor ?? null);
  const q = filters.q.trim();
  const statuses = filters.incluirCancelados ? (["completado", "cancelado"] as const) : (["completado"] as const);
  const found = await db
    .select({
      id: projects.id,
      name: projects.name,
      status: projects.status,
      closedAt: projects.closedAt,
      updatedAt: projects.updatedAt,
      progress: projects.progress,
      endDate: projects.endDate,
      coverDriveFileId: projects.coverDriveFileId,
      coverUpdatedAt: projects.coverUpdatedAt,
      photosFolderId: projects.photosFolderId,
      projectKind: projects.projectKind,
      managerId: projects.managerId,
      managerName: staff.name,
      clientName: contacts.name,
      sortKey: sql<string>`${sortKey}::text`,
    })
    .from(projects)
    .leftJoin(staff, eq(staff.id, projects.managerId))
    .leftJoin(contacts, eq(contacts.id, projects.clientId))
    .where(
      and(
        isNull(projects.deletedAt),
        inArray(projects.status, [...statuses]),
        filters.responsable ? eq(projects.managerId, filters.responsable) : undefined,
        q
          ? isAdmin
            ? or(ilike(projects.name, `%${q}%`), ilike(contacts.name, `%${q}%`))
            : ilike(projects.name, `%${q}%`)
          : undefined,
        cursor ? sql`(${sortKey}, ${projects.id}) < (${cursor.key}::timestamptz, ${cursor.id}::uuid)` : undefined,
      ),
    )
    .orderBy(desc(sortKey), desc(projects.id))
    .limit(TERMINADOS_PAGE_SIZE + 1);

  const page = found.slice(0, TERMINADOS_PAGE_SIZE);
  const last = found.length > TERMINADOS_PAGE_SIZE ? page[page.length - 1] : null;
  // A project closed before closed_at existed falls back to its last update, the same date the sort and "Este año" use.
  const rows: TerminadoRow[] = page.map((r) => ({
    id: r.id,
    name: r.name,
    status: r.status === "cancelado" ? "cancelado" : "completado",
    closedAt: (r.closedAt ?? r.updatedAt).toISOString(),
    endDate: r.endDate,
    finalProgress: r.progress,
    finalProgressPct: r.progress,
    deliveredOnTime:
      r.status === "cancelado" || !r.endDate ? null : (r.closedAt ?? r.updatedAt).toISOString().slice(0, 10) <= r.endDate,
    coverUrl:
      r.coverDriveFileId || r.coverUpdatedAt || r.photosFolderId ? projectCoverUrl(r.id, r.coverUpdatedAt, 128) : null,
    managerId: r.managerId,
    managerName: r.managerName,
    clientName: isAdmin ? r.clientName : null,
    projectKind: r.projectKind,
  }));
  // The KPI row counts every completed project, not only the loaded page; one extra statement on the first page only.
  const [k] = cursor
    ? [null]
    : await db
        .select({
          total: sql<number>`count(*)::int`,
          thisYear: sql<number>`(count(*) filter (where extract(year from ${sortKey}) = extract(year from now())))::int`,
          onTime: sql<number>`(count(*) filter (where ${projects.endDate} is not null and ${projects.closedAt}::date <= ${projects.endDate}))::int`,
          late: sql<number>`(count(*) filter (where ${projects.endDate} is not null and ${projects.closedAt}::date > ${projects.endDate}))::int`,
        })
        .from(projects)
        .where(and(isNull(projects.deletedAt), eq(projects.status, "completado")));
  const kpis = k ?? { total: 0, thisYear: 0, onTime: 0, late: 0 };
  return { rows, kpis, nextCursor: last ? `${last.sortKey}|${last.id}` : null };
}

const CURSOR_RE = /^(.+)\|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

function parseTerminadosCursor(cursor: string | null): { key: string; id: string } | null {
  const match = cursor ? CURSOR_RE.exec(cursor) : null;
  if (!match || Number.isNaN(Date.parse(match[1]))) return null;
  return { key: match[1], id: match[2] };
}

/**
 * `qk.proyectos.fotos(id)`: the latest 5 Fotos de obra of a project (#1212),
 * read from the cached `drive_files` metadata in one statement, never from
 * Drive; empty without `canViewProjects` or when the project does not exist.
 */
export async function loadProyectoFotos(user: AuthenticatedUser, input: { id: string }): Promise<ProyectoFotosData> {
  if (!resolveProjectsCapabilities(user).canViewProjects) return { photos: [], coverDriveFileId: null };
  return loadObraPhotos(input.id);
}
