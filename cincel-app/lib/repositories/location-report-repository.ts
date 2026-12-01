import "server-only";

import { and, asc, between, eq, exists, inArray, isNull } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { positions, projects, staff, staffPositions, timeEntries, timeEntrySegments, workSites } from "@/lib/db/schema";
import type { ReportEntryRow, ReportSegmentRow } from "@/lib/time-tracking/location-report";
import type { LocationReportFilters } from "@/lib/types/work-location";
import type { LocationReportOptions } from "@/lib/types/work-location-report";

/**
 * Reads behind the Personas › Ubicaciones report (#1193): the jornadas of a
 * date range with their segments, joined with the site, project and person
 * names. `loadLocationReport` in `work-location-repository.ts` aggregates
 * them. Authorization is the caller's (`canViewTeamHours`).
 */

function fullName(row: { name: string; lastName: string | null }): string {
  return [row.name, row.lastName].map((part) => part?.trim()).filter(Boolean).join(" ");
}

/** The jornadas of `[from, to]` (local work dates) with their segments, filtered by person and área (puesto). The kind filter is applied by the aggregation. */
export async function listReportEntries(
  filters: Pick<LocationReportFilters, "from" | "to" | "staffId" | "areaId">,
): Promise<ReportEntryRow[]> {
  const conditions = [between(timeEntries.workDate, filters.from, filters.to), isNull(staff.deletedAt)];
  if (filters.staffId) conditions.push(eq(timeEntries.staffId, filters.staffId));
  if (filters.areaId) {
    conditions.push(
      exists(
        db
          .select({ one: staffPositions.staffId })
          .from(staffPositions)
          .where(and(eq(staffPositions.staffId, timeEntries.staffId), eq(staffPositions.positionId, filters.areaId))),
      ),
    );
  }
  const entries = await db
    .select({
      id: timeEntries.id,
      staffId: timeEntries.staffId,
      name: staff.name,
      lastName: staff.lastName,
      workDate: timeEntries.workDate,
      startedAt: timeEntries.startedAt,
      endedAt: timeEntries.endedAt,
      source: timeEntries.source,
      locationKind: timeEntries.locationKind,
      pauses: timeEntries.pauses,
    })
    .from(timeEntries)
    .innerJoin(staff, eq(staff.id, timeEntries.staffId))
    .where(and(...conditions))
    .orderBy(asc(timeEntries.workDate), asc(timeEntries.startedAt));
  if (entries.length === 0) return [];

  const segmentRows = await db
    .select({
      id: timeEntrySegments.id,
      timeEntryId: timeEntrySegments.timeEntryId,
      startedAt: timeEntrySegments.startedAt,
      endedAt: timeEntrySegments.endedAt,
      kind: timeEntrySegments.locationKind,
      siteId: timeEntrySegments.siteId,
      projectId: timeEntrySegments.projectId,
      otherLabel: timeEntrySegments.otherLabel,
      verification: timeEntrySegments.verification,
      source: timeEntrySegments.source,
      siteName: workSites.name,
      projectName: projects.name,
    })
    .from(timeEntrySegments)
    .leftJoin(workSites, eq(workSites.id, timeEntrySegments.siteId))
    .leftJoin(projects, eq(projects.id, timeEntrySegments.projectId))
    .where(inArray(timeEntrySegments.timeEntryId, entries.map((e) => e.id)))
    .orderBy(asc(timeEntrySegments.startedAt));

  const byEntry = new Map<string, ReportSegmentRow[]>();
  for (const row of segmentRows) {
    const list = byEntry.get(row.timeEntryId) ?? [];
    list.push({
      id: row.id,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      kind: row.kind,
      siteId: row.siteId,
      projectId: row.projectId,
      siteName: row.siteName,
      projectName: row.projectName,
      otherLabel: row.otherLabel,
      verification: row.verification,
      source: row.source,
    });
    byEntry.set(row.timeEntryId, list);
  }

  return entries.map((entry) => ({
    entryId: entry.id,
    staffId: entry.staffId,
    staffName: fullName(entry) || "Sin nombre",
    workDate: entry.workDate,
    startedAt: entry.startedAt,
    endedAt: entry.endedAt,
    source: entry.source,
    locationKind: entry.locationKind,
    pauses: entry.pauses ?? [],
    segments: byEntry.get(entry.id) ?? [],
  }));
}

/** The people and puestos the report's filters offer: active staff and active puestos. */
export async function listReportOptions(): Promise<LocationReportOptions> {
  const [people, areas] = await Promise.all([
    db
      .select({ id: staff.id, name: staff.name, lastName: staff.lastName })
      .from(staff)
      .where(and(eq(staff.active, true), isNull(staff.deletedAt)))
      .orderBy(asc(staff.name)),
    db
      .select({ id: positions.id, name: positions.name })
      .from(positions)
      .where(and(eq(positions.active, true), isNull(positions.deletedAt)))
      .orderBy(asc(positions.sortOrder), asc(positions.name)),
  ]);
  return { people: people.map((p) => ({ id: p.id, name: fullName(p) })), areas };
}
