/**
 * Work-location segment functions (#1193): starting a jornada at a location,
 * changing it, closing the open segment and computing hours per location.
 * Pure and client-safe; the database access is in
 * `work-location-repository.ts`. Stubs: #1193 owns the bodies. A jornada's
 * segments are contiguous, with no gaps or overlaps, and at most one is open.
 */
import { stubDefault } from "@/lib/stubs";
import type { LocationHours, SegmentWithPauses, TimeEntrySegment, WorkLocationChoice } from "@/lib/types/work-location";

/** The segments that starting a jornada at `choice` at `now` produces. Stub: none. */
export function openingSegment(input: {
  timeEntryId: string;
  choice: WorkLocationChoice;
  now: string;
  source: TimeEntrySegment["source"];
}): TimeEntrySegment | null {
  return stubDefault(null, input);
}

/** "Cambiar ubicación": closes the open segment at `now` and opens a contiguous one. Stub: the segments unchanged. */
export function changeSegmentLocation(input: {
  segments: TimeEntrySegment[];
  choice: WorkLocationChoice;
  now: string;
  source: TimeEntrySegment["source"];
}): TimeEntrySegment[] {
  return stubDefault(input.segments, input);
}

/** Ends the jornada: closes the open segment at `now`. Stub: the segments unchanged. */
export function closeOpenSegment(segments: TimeEntrySegment[], now: string): TimeEntrySegment[] {
  return stubDefault(segments, now);
}

/** Hours per location kind: each segment's duration minus the pauses that fall inside it. Stub: all zero. */
export function hoursByLocation(segments: SegmentWithPauses[], now: string): LocationHours {
  return stubDefault({ oficina: 0, home_office: 0, obra: 0, otro: 0, sin_ubicacion: 0 }, segments, now);
}
