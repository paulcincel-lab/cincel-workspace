/**
 * Segments of a jornada (#1193): `time_entry_segments`. Authorization is
 * checked by the callers (own entries only, except the report). Every write
 * takes the executor so it can join the transaction of the clock. At most one
 * segment per entry is open (partial unique index); a person's coordinates are
 * never stored, only the verification result.
 */
import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { timeEntries, timeEntrySegments } from "@/lib/db/schema";
import type { FlowExecutor } from "@/lib/project-flow/db";
import type { TimeEntrySegment } from "@/lib/types/work-location";

type SegmentRow = typeof timeEntrySegments.$inferSelect;

function toSegment(row: SegmentRow): TimeEntrySegment {
  return {
    id: row.id,
    timeEntryId: row.timeEntryId,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt ? row.endedAt.toISOString() : null,
    locationKind: row.locationKind,
    siteId: row.siteId,
    projectId: row.projectId,
    otherLabel: row.otherLabel,
    verification: row.verification,
    source: row.source,
  };
}

/** The segments of some time entries, oldest first. */
export async function listSegments(timeEntryIds: string[], executor: FlowExecutor = db): Promise<TimeEntrySegment[]> {
  const ids = [...new Set(timeEntryIds)];
  if (ids.length === 0) return [];
  const rows = await executor
    .select()
    .from(timeEntrySegments)
    .where(inArray(timeEntrySegments.timeEntryId, ids))
    .orderBy(asc(timeEntrySegments.timeEntryId), asc(timeEntrySegments.startedAt));
  return rows.map(toSegment);
}

/** One segment with the staff that owns its entry; null when it does not exist. */
export async function getSegmentWithOwner(
  segmentId: string,
  executor: FlowExecutor = db,
): Promise<{ segment: TimeEntrySegment; staffId: string } | null> {
  const [row] = await executor
    .select({ segment: timeEntrySegments, staffId: timeEntries.staffId })
    .from(timeEntrySegments)
    .innerJoin(timeEntries, eq(timeEntries.id, timeEntrySegments.timeEntryId))
    .where(eq(timeEntrySegments.id, segmentId))
    .limit(1);
  return row ? { segment: toSegment(row.segment), staffId: row.staffId } : null;
}

/** Opens a segment; the database allows one open segment per entry. */
export async function openSegment(
  input: Omit<TimeEntrySegment, "id" | "endedAt">,
  executor: FlowExecutor = db,
): Promise<TimeEntrySegment> {
  const [row] = await executor
    .insert(timeEntrySegments)
    .values({
      timeEntryId: input.timeEntryId,
      startedAt: new Date(input.startedAt),
      endedAt: null,
      locationKind: input.locationKind,
      siteId: input.siteId,
      projectId: input.projectId,
      otherLabel: input.otherLabel,
      verification: input.verification,
      source: input.source,
    })
    .returning();
  return toSegment(row);
}

/** Closes the open segment of an entry at `endedAt`; null when none was open. */
export async function closeOpenSegmentOf(
  timeEntryId: string,
  endedAt: string,
  executor: FlowExecutor = db,
): Promise<TimeEntrySegment | null> {
  const [open] = await executor
    .select({ startedAt: timeEntrySegments.startedAt })
    .from(timeEntrySegments)
    .where(and(eq(timeEntrySegments.timeEntryId, timeEntryId), isNull(timeEntrySegments.endedAt)))
    .limit(1);
  if (!open) return null;
  // A clock skew must never break `ended_at >= started_at`.
  const end = new Date(Math.max(Date.parse(endedAt), open.startedAt.getTime()));
  const [row] = await executor
    .update(timeEntrySegments)
    .set({ endedAt: end })
    .where(and(eq(timeEntrySegments.timeEntryId, timeEntryId), isNull(timeEntrySegments.endedAt)))
    .returning();
  return row ? toSegment(row) : null;
}

/** Corrects where a segment took place. */
export async function updateSegmentLocation(
  segmentId: string,
  patch: Pick<TimeEntrySegment, "locationKind" | "siteId" | "projectId" | "otherLabel" | "verification">,
  executor: FlowExecutor = db,
): Promise<TimeEntrySegment | null> {
  const [row] = await executor
    .update(timeEntrySegments)
    .set(patch)
    .where(eq(timeEntrySegments.id, segmentId))
    .returning();
  return row ? toSegment(row) : null;
}
