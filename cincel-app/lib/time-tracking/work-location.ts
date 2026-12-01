/**
 * Work-location segment functions (#1193): starting a jornada at a location,
 * changing it, closing the open segment and computing hours per location.
 * Pure and client-safe; the database access is in
 * `work-location-repository.ts`. A jornada's segments are contiguous, with no
 * gaps or overlaps, and at most one is open. A new segment has `id: ""`
 * until the repository inserts it.
 */
import {
  WORK_LOCATION_LABEL,
  type LocationHours,
  type SegmentWithPauses,
  type TimeEntrySegment,
  type WorkLocationChoice,
} from "@/lib/types/work-location";

const MAX_OTHER_LABEL = 120;

/** The choice with only the fields its kind uses; null when it is not a valid answer (`otro` without text). */
export function normalizeChoice(choice: WorkLocationChoice): Required<WorkLocationChoice> | null {
  const verification = choice.verification ?? "sin_verificar";
  const base = { siteId: null, projectId: null, otherLabel: null, verification };
  switch (choice.kind) {
    case "oficina":
      return { ...base, kind: "oficina", siteId: choice.siteId ?? null };
    case "home_office":
      return { ...base, kind: "home_office" };
    case "obra":
      return { ...base, kind: "obra", projectId: choice.projectId ?? null, siteId: choice.siteId ?? null };
    case "otro": {
      const label = (choice.otherLabel ?? "").trim().slice(0, MAX_OTHER_LABEL);
      return label ? { ...base, kind: "otro", otherLabel: label } : null;
    }
    default:
      return null;
  }
}

/** Whether two choices point at the same place (the verification result does not count). */
export function sameLocation(
  a: Pick<WorkLocationChoice, "kind" | "siteId" | "projectId" | "otherLabel">,
  b: Pick<WorkLocationChoice, "kind" | "siteId" | "projectId" | "otherLabel">,
): boolean {
  return (
    a.kind === b.kind &&
    (a.siteId ?? null) === (b.siteId ?? null) &&
    (a.projectId ?? null) === (b.projectId ?? null) &&
    (a.otherLabel ?? null) === (b.otherLabel ?? null)
  );
}

/** The place of a segment as an answer to "¿Dónde trabajas hoy?". */
export function segmentChoice(segment: Pick<TimeEntrySegment, "locationKind" | "siteId" | "projectId" | "otherLabel">): WorkLocationChoice {
  return { kind: segment.locationKind, siteId: segment.siteId, projectId: segment.projectId, otherLabel: segment.otherLabel };
}

/** "Oficina", "Home office", "Obra" or the free text of "Otro". */
export function locationLabel(segment: Pick<TimeEntrySegment, "locationKind" | "otherLabel">): string {
  if (segment.locationKind === "otro" && segment.otherLabel) return segment.otherLabel;
  return WORK_LOCATION_LABEL[segment.locationKind];
}

/** The open segment of a jornada, if any. */
export function openSegmentOf(segments: readonly TimeEntrySegment[]): TimeEntrySegment | null {
  return segments.find((segment) => segment.endedAt === null) ?? null;
}

/** The segment that starting a jornada at `choice` at `now` produces; null when the choice is not valid. */
export function openingSegment(input: {
  timeEntryId: string;
  choice: WorkLocationChoice;
  now: string;
  source: TimeEntrySegment["source"];
}): TimeEntrySegment | null {
  const choice = normalizeChoice(input.choice);
  if (!choice) return null;
  return {
    id: "",
    timeEntryId: input.timeEntryId,
    startedAt: input.now,
    endedAt: null,
    locationKind: choice.kind,
    siteId: choice.siteId,
    projectId: choice.projectId,
    otherLabel: choice.otherLabel,
    verification: choice.verification,
    source: input.source,
  };
}

/** `at`, but never before `startedAt`: a clock skew must not break `ended_at >= started_at`. */
function notBefore(at: string, startedAt: string): string {
  return Date.parse(at) < Date.parse(startedAt) ? startedAt : at;
}

/**
 * "Cambiar ubicación": closes the open segment at `now` and opens a contiguous
 * one. Unchanged when no segment is open, when the choice is not valid or
 * when it is the place the person already is.
 */
export function changeSegmentLocation(input: {
  segments: TimeEntrySegment[];
  choice: WorkLocationChoice;
  now: string;
  source: TimeEntrySegment["source"];
}): TimeEntrySegment[] {
  const open = openSegmentOf(input.segments);
  const choice = normalizeChoice(input.choice);
  if (!open || !choice || sameLocation(segmentChoice(open), choice)) return input.segments;
  const at = notBefore(input.now, open.startedAt);
  const next = openingSegment({ timeEntryId: open.timeEntryId, choice, now: at, source: input.source });
  if (!next) return input.segments;
  return [...input.segments.map((segment) => (segment === open ? { ...segment, endedAt: at } : segment)), next];
}

/** Ends the jornada: closes the open segment at `now`. */
export function closeOpenSegment(segments: TimeEntrySegment[], now: string): TimeEntrySegment[] {
  const open = openSegmentOf(segments);
  if (!open) return segments;
  const at = notBefore(now, open.startedAt);
  return segments.map((segment) => (segment === open ? { ...segment, endedAt: at } : segment));
}

/** Milliseconds of `[from, to]` that fall inside `[start, end]`. */
function overlapMs(from: number, to: number, start: number, end: number): number {
  return Math.max(0, Math.min(to, end) - Math.max(from, start));
}

/** Hours per location kind: each segment's duration minus the pauses that fall inside it. */
export function hoursByLocation(segments: SegmentWithPauses[], now: string): LocationHours {
  const hours: LocationHours = { oficina: 0, home_office: 0, obra: 0, otro: 0, sin_ubicacion: 0 };
  const nowMs = Date.parse(now);
  for (const segment of segments) {
    const start = Date.parse(segment.startedAt);
    const end = segment.endedAt === null ? nowMs : Date.parse(segment.endedAt);
    if (!(end > start)) continue;
    let paused = 0;
    for (const pause of segment.pauses) {
      const from = Date.parse(pause.from);
      const to = pause.to === null ? end : Date.parse(pause.to);
      paused += overlapMs(from, to, start, end);
    }
    hours[segment.locationKind] += Math.max(0, end - start - paused) / 3_600_000;
  }
  return hours;
}

/** Great-circle distance in meters between two coordinates (haversine). */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * The only thing the browser check keeps: `dentro` or `fuera` of the site's
 * radius, or `sin_verificar` when the site has no coordinates. The person's
 * coordinates are used here and then dropped, never stored or sent.
 */
export function verifyAgainstSite(
  position: { lat: number; lng: number },
  site: { lat: number | null; lng: number | null; radiusM: number },
): "dentro" | "fuera" | "sin_verificar" {
  if (site.lat === null || site.lng === null) return "sin_verificar";
  return distanceMeters(position, { lat: site.lat, lng: site.lng }) <= site.radiusM ? "dentro" : "fuera";
}
