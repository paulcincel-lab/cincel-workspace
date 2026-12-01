/**
 * Server logic of the work location of a jornada (#1193): the policy at the
 * start, "Cambiar ubicación", the picker data, the sidebar line and the
 * corrections of Mi espacio. Pure decisions live in `work-location.ts`; every
 * write here runs in one transaction and records a `history_events` row of
 * entity `time_entry`. Only the verification result is stored, never a
 * person's coordinates.
 */
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { projects, timeEntries, workSites } from "@/lib/db/schema";
import type { FlowDb, FlowExecutor } from "@/lib/project-flow/db";
import { recordChange } from "@/lib/repositories/history-repository";
import { timeEntriesRepository, type TimeEntryRow } from "@/lib/repositories/time-entries-repository";
import {
  closeOpenSegmentOf,
  getSegmentWithOwner,
  getStaffWorkDefaults,
  listSegments,
  listWorkSites,
  openSegment,
  updateSegmentLocation,
} from "@/lib/repositories/work-location-repository";
import { getWorkLocationSettings } from "@/lib/time-tracking/work-location-policy";
import type { WorkLocationSettings } from "@/lib/time-tracking/work-location-settings";
import {
  changeSegmentLocation,
  locationLabel,
  normalizeChoice,
  openingSegment,
  openSegmentOf,
  sameLocation,
  segmentChoice,
} from "@/lib/time-tracking/work-location";
import type { TimeEntrySource, TodayStatus } from "@/lib/types/redesign";
import {
  WORK_LOCATION_LABEL,
  type MyDaySegments,
  type SegmentView,
  type StaffWorkDefaults,
  type TimeEntrySegment,
  type TodayLocation,
  type WorkLocationChoice,
  type WorkLocationPickerData,
} from "@/lib/types/work-location";

/** The places a choice points at, to say them in words. */
type Names = { sites: Map<string, string>; projects: Map<string, string> };

async function namesOf(
  executor: FlowExecutor,
  segments: ReadonlyArray<Pick<TimeEntrySegment, "siteId" | "projectId">>,
): Promise<Names> {
  const siteIds = [...new Set(segments.map((s) => s.siteId).filter((id): id is string => id !== null))];
  const projectIds = [...new Set(segments.map((s) => s.projectId).filter((id): id is string => id !== null))];
  const [siteRows, projectRows] = await Promise.all([
    siteIds.length ? executor.select({ id: workSites.id, name: workSites.name }).from(workSites).where(inArray(workSites.id, siteIds)) : [],
    projectIds.length ? executor.select({ id: projects.id, name: projects.name }).from(projects).where(inArray(projects.id, projectIds)) : [],
  ]);
  return {
    sites: new Map(siteRows.map((row) => [row.id, row.name])),
    projects: new Map(projectRows.map((row) => [row.id, row.name])),
  };
}

function detailOf(place: Pick<TimeEntrySegment, "siteId" | "projectId">, names: Names): string | null {
  return (place.projectId && names.projects.get(place.projectId)) || (place.siteId && names.sites.get(place.siteId)) || null;
}

/** "Oficina · Sede Centro", "Obra · Casa Lomas", "Otro: Visita a proveedor": the text of a history row. */
export function describePlace(
  place: Pick<TimeEntrySegment, "locationKind" | "otherLabel" | "siteId" | "projectId">,
  names: Names,
): string {
  const label = place.locationKind === "otro" ? `Otro: ${place.otherLabel ?? ""}`.trim() : WORK_LOCATION_LABEL[place.locationKind];
  const detail = detailOf(place, names);
  return detail ? `${label} · ${detail}` : label;
}

/** A choice made valid for this policy and these places; `INVALID: location | site | project` otherwise. */
export async function prepareChoice(
  raw: WorkLocationChoice,
  policy: WorkLocationSettings,
  executor: FlowExecutor = db,
): Promise<Required<WorkLocationChoice>> {
  const choice = normalizeChoice(raw);
  if (!choice) throw new Error("INVALID: location");
  // Without the admin's browser check nothing is verified; home office and otro have nothing to check.
  const checkable = policy.verify.enabled && (choice.kind === "oficina" || choice.kind === "obra");
  const verification = checkable ? choice.verification : "sin_verificar";
  if (choice.kind === "oficina" && choice.siteId) {
    const sites = await listWorkSites({ activeOnly: true });
    if (!sites.some((site) => site.id === choice.siteId && site.kind === "oficina")) throw new Error("INVALID: site");
  }
  if (choice.kind === "obra") {
    if (choice.projectId) {
      const [project] = await executor
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, choice.projectId), isNull(projects.deletedAt)))
        .limit(1);
      if (!project) throw new Error("INVALID: project");
      // The obra site of that project, when Ajustes created one, so the report can group by site.
      const sites = await listWorkSites({ activeOnly: true });
      const site = sites.find((candidate) => candidate.kind === "obra" && candidate.projectId === choice.projectId);
      return { ...choice, siteId: site?.id ?? null, verification };
    }
    return { ...choice, siteId: null, verification };
  }
  return { ...choice, verification };
}

/** The person's default location as an answer; only the ones that need nothing else (oficina, home office). */
export function defaultAsChoice(defaults: StaffWorkDefaults | null): WorkLocationChoice | null {
  if (!defaults?.defaultKind) return null;
  if (defaults.defaultKind === "oficina") return { kind: "oficina", siteId: defaults.defaultSiteId };
  if (defaults.defaultKind === "home_office") return { kind: "home_office" };
  return null;
}

/**
 * The location a clock-in stores. An answer is validated whatever the policy
 * (the assistant may give one); without one, "siempre" requires it
 * (`LOCATION_REQUIRED`), "solo si cambia" falls back to the person's default
 * and "nunca" starts the jornada without a location.
 */
export async function resolveStartChoice(
  raw: WorkLocationChoice | null | undefined,
  staffId: string,
  executor: FlowExecutor = db,
): Promise<Required<WorkLocationChoice> | null> {
  const policy = await getWorkLocationSettings();
  if (raw) return prepareChoice(raw, policy, executor);
  if (policy.ask === "nunca") return null;
  const fallback = policy.ask === "solo_si_cambia" ? defaultAsChoice(await getStaffWorkDefaults(staffId)) : null;
  if (fallback) return prepareChoice(fallback, policy, executor);
  throw new Error("LOCATION_REQUIRED: ¿Dónde trabajas hoy?");
}

/** The sidebar and login data: policy, places and default. Auth is the caller's session. */
export async function pickerData(staffId: string, executor: FlowExecutor = db): Promise<WorkLocationPickerData> {
  const policy = await getWorkLocationSettings();
  const [sites, projectRows, defaults] = await Promise.all([
    listWorkSites({ activeOnly: true }),
    executor
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(and(isNull(projects.deletedAt), sql`${projects.status} in ('activo','pausado')`))
      .orderBy(asc(projects.name)),
    getStaffWorkDefaults(staffId),
  ]);
  return {
    ask: policy.ask,
    allowChange: policy.allowChange,
    verifyEnabled: policy.verify.enabled,
    verifyRequired: policy.verify.enabled && policy.verify.requireForOficinaObra,
    sites,
    projects: projectRows,
    defaultChoice: defaultAsChoice(defaults),
  };
}

/** The status with the location fields (#1193): the open segment, the policy at the start and the change switch. */
export async function withLocation(
  status: TodayStatus,
  entries: ReadonlyArray<Pick<TimeEntryRow, "id" | "endedAt">>,
  executor: FlowExecutor = db,
): Promise<TodayStatus> {
  if (!status.enabled) return status;
  const policy = await getWorkLocationSettings();
  const open = entries.find((entry) => entry.endedAt === null);
  let location: TodayLocation | null = null;
  if (open) {
    const segment = openSegmentOf(await listSegments([open.id], executor));
    if (segment) {
      const names = await namesOf(executor, [segment]);
      location = {
        kind: segment.locationKind,
        label: locationLabel(segment),
        detail: detailOf(segment, names),
        since: segment.startedAt,
      };
    }
  }
  return { ...status, location, locationAsk: policy.ask, allowChangeLocation: policy.allowChange };
}

/**
 * "Cambiar ubicación": closes the open segment and opens a contiguous one at
 * `now`, in one transaction that first locks the open entry. `NOT_ON` when no
 * jornada is open, `LOCATION_CHANGE_DISABLED` when the admin turned it off.
 * Returns the segments of the entry.
 */
export async function changeWorkLocation(
  database: FlowDb,
  staffId: string,
  raw: WorkLocationChoice,
  now: Date,
  source: TimeEntrySource = "sidebar",
): Promise<TimeEntrySegment[]> {
  const policy = await getWorkLocationSettings();
  if (!policy.allowChange) throw new Error("LOCATION_CHANGE_DISABLED: ubicación");
  return database.transaction(async (tx) => {
    const [openEntry] = await timeEntriesRepository.list(tx, staffId, { where: isNull(timeEntries.endedAt), limit: 1 });
    if (!openEntry) throw new Error("NOT_ON");
    const entry = await timeEntriesRepository.lockForUpdate(tx, staffId, openEntry.id);
    if (entry.endedAt !== null) throw new Error("NOT_ON");
    const choice = await prepareChoice(raw, policy, tx);
    const before = await listSegments([entry.id], tx);
    const current = openSegmentOf(before);
    // A jornada that started without a location gets its first segment now.
    let next: TimeEntrySegment | undefined;
    let closedAt: string | null = null;
    if (current) {
      const after = changeSegmentLocation({ segments: before, choice, now: now.toISOString(), source });
      if (after === before) return before;
      next = after[after.length - 1];
      closedAt = after.find((segment) => segment.id === current.id)?.endedAt ?? null;
    } else {
      next = openingSegment({ timeEntryId: entry.id, choice, now: now.toISOString(), source }) ?? undefined;
    }
    if (!next) throw new Error("INVALID: location");
    if (current && closedAt) await closeOpenSegmentOf(entry.id, closedAt, tx);
    const opened = await openSegment(
      {
        timeEntryId: next.timeEntryId,
        startedAt: next.startedAt,
        locationKind: next.locationKind,
        siteId: next.siteId,
        projectId: next.projectId,
        otherLabel: next.otherLabel,
        verification: next.verification,
        source: next.source,
      },
      tx,
    );
    if (entry.locationKind === null) await timeEntriesRepository.update(tx, staffId, entry.id, { locationKind: opened.locationKind });
    const names = await namesOf(tx, [...(current ? [current] : []), opened]);
    await recordChange(
      {
        entity: "time_entry",
        entityId: entry.id,
        actorId: staffId,
        field: "location",
        before: current ? describePlace(current, names) : null,
        after: describePlace(opened, names),
      },
      tx,
    );
    return [...before.map((segment) => (segment.id === current?.id ? { ...segment, endedAt: closedAt ?? segment.endedAt } : segment)), opened];
  });
}

/** The signed-in person's jornadas of one day with their segments (Mi espacio). Own rows only. */
export async function mySegments(staffId: string, date: string, executor: FlowExecutor = db): Promise<MyDaySegments> {
  const entries = await timeEntriesRepository.list(executor, staffId, {
    where: eq(timeEntries.workDate, date),
    orderBy: [asc(timeEntries.startedAt)],
  });
  const segments = await listSegments(
    entries.map((entry) => entry.id),
    executor,
  );
  const names = await namesOf(executor, segments);
  const view = (segment: TimeEntrySegment): SegmentView => ({
    ...segment,
    siteName: segment.siteId ? (names.sites.get(segment.siteId) ?? null) : null,
    projectName: segment.projectId ? (names.projects.get(segment.projectId) ?? null) : null,
  });
  return {
    date,
    entries: entries.map((entry) => ({
      entryId: entry.id,
      startedAt: entry.startedAt.toISOString(),
      endedAt: entry.endedAt ? entry.endedAt.toISOString() : null,
      segments: segments.filter((segment) => segment.timeEntryId === entry.id).map(view),
    })),
  };
}

/**
 * Corrects where one of the caller's segments took place and records the
 * change in `history_events` (entity `time_entry`). `NOT_FOUND` when the
 * segment does not exist, `FORBIDDEN` when it belongs to someone else. The
 * browser check result is cleared when the place changes: it no longer
 * describes it.
 */
export async function correctSegment(
  database: FlowDb,
  staffId: string,
  segmentId: string,
  raw: WorkLocationChoice,
): Promise<SegmentView> {
  const policy = await getWorkLocationSettings();
  return database.transaction(async (tx) => {
    const found = await getSegmentWithOwner(segmentId, tx);
    if (!found) throw new Error("NOT_FOUND: segmento");
    if (found.staffId !== staffId) throw new Error("FORBIDDEN: segmento");
    const choice = await prepareChoice(raw, policy, tx);
    const { segment } = found;
    const samePlace = sameLocation(segmentChoice(segment), choice);
    const updated =
      samePlace
        ? segment
        : ((await updateSegmentLocation(
            segment.id,
            {
              locationKind: choice.kind,
              siteId: choice.siteId,
              projectId: choice.projectId,
              otherLabel: choice.otherLabel,
              verification: "sin_verificar",
            },
            tx,
          )) ?? segment);
    const names = await namesOf(tx, [segment, updated]);
    if (!samePlace) {
      const siblings = await listSegments([segment.timeEntryId], tx);
      if (siblings[0]?.id === segment.id) {
        await tx.update(timeEntries).set({ locationKind: updated.locationKind }).where(eq(timeEntries.id, segment.timeEntryId));
      }
      await recordChange(
        {
          entity: "time_entry",
          entityId: segment.timeEntryId,
          actorId: staffId,
          field: "location",
          before: describePlace(segment, names),
          after: describePlace(updated, names),
        },
        tx,
      );
    }
    return {
      ...updated,
      siteName: updated.siteId ? (names.sites.get(updated.siteId) ?? null) : null,
      projectName: updated.projectId ? (names.projects.get(updated.projectId) ?? null) : null,
    };
  });
}

