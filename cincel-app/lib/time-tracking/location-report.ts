/**
 * Personas › Ubicaciones report (#1193): pure aggregation of the jornadas and
 * their segments. Hours of a segment are its duration minus the pauses that
 * fall inside it, so every total equals the sum of the segment hours minus
 * pauses, whatever the filter. A jornada without segments counts as "Sin
 * ubicación" (existing entries are not back-filled). Client-safe: the
 * database reads are in `lib/repositories/location-report-repository.ts`.
 */
import { z } from "zod";

import type { TimeEntryPause } from "@/lib/db/schema/time";
import { addDays } from "@/lib/time-tracking/local-time";
import type { PersonDayDetail } from "@/lib/types/work-location-report";
import type {
  LocationHours,
  LocationReport,
  LocationReportFilters,
  LocationVerification,
  WorkLocationKind,
  WorkSegmentSource,
} from "@/lib/types/work-location";
import { WORK_LOCATION_KINDS, WORK_LOCATION_LABEL } from "@/lib/types/work-location";
import { buildCsv } from "@/lib/utils/export-service";

/** Longest range the report loads, in days. */
export const LOCATION_REPORT_MAX_DAYS = 93;

export type ReportLocationKind = WorkLocationKind | "sin_ubicacion";

export const REPORT_LOCATION_KINDS: readonly ReportLocationKind[] = [...WORK_LOCATION_KINDS, "sin_ubicacion"];

export const REPORT_LOCATION_LABEL: Record<ReportLocationKind, string> = {
  ...WORK_LOCATION_LABEL,
  sin_ubicacion: "Sin ubicación",
};

const isoDate = z.iso.date();
const optionalId = z.string().uuid().nullable();

/** Input of the report reads and the CSV export. */
export const LocationReportFiltersSchema = z
  .object({
    from: isoDate,
    to: isoDate,
    staffId: optionalId,
    areaId: optionalId,
    kind: z.enum(["oficina", "home_office", "obra", "otro", "sin_ubicacion"]).nullable(),
  })
  .strict()
  .refine((v) => v.from <= v.to, { path: ["to"], message: "INVALID" })
  .refine((v) => daysBetween(v.from, v.to) < LOCATION_REPORT_MAX_DAYS, { path: ["to"], message: "INVALID" });

export const PersonDayInputSchema = z.object({ staffId: z.string().uuid(), date: isoDate }).strict();

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

/** Every date from `from` to `to`, inclusive. */
export function datesInRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < LOCATION_REPORT_MAX_DAYS; d = addDays(d, 1)) out.push(d);
  return out;
}

export type ReportSegmentRow = {
  id: string;
  startedAt: Date;
  endedAt: Date | null;
  kind: WorkLocationKind;
  siteId: string | null;
  projectId: string | null;
  siteName: string | null;
  projectName: string | null;
  otherLabel: string | null;
  verification: LocationVerification;
  source: WorkSegmentSource;
};

export type ReportEntryRow = {
  entryId: string;
  staffId: string;
  staffName: string;
  workDate: string;
  startedAt: Date;
  endedAt: Date | null;
  source: WorkSegmentSource;
  /** `time_entries.location_kind`; null = "Sin ubicación". */
  locationKind: WorkLocationKind | null;
  pauses: TimeEntryPause[];
  segments: ReportSegmentRow[];
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Seconds of `[start, end]` not covered by any pause (pauses are clipped to it and merged). */
export function netSeconds(startMs: number, endMs: number, pauses: TimeEntryPause[]): number {
  if (endMs <= startMs) return 0;
  const clipped = pauses
    .map((p) => {
      const from = Math.max(Date.parse(p.from), startMs);
      const to = Math.min(p.to === null ? endMs : Date.parse(p.to), endMs);
      return { from, to };
    })
    .filter((p) => Number.isFinite(p.from) && Number.isFinite(p.to) && p.to > p.from)
    .sort((a, b) => a.from - b.from);
  let paused = 0;
  let cursor = -Infinity;
  for (const p of clipped) {
    const from = Math.max(p.from, cursor);
    if (p.to > from) paused += p.to - from;
    cursor = Math.max(cursor, p.to);
  }
  return (endMs - startMs - paused) / 1000;
}

/** Minutes of `[start, end]` covered by a pause. */
function pausedMinutes(startMs: number, endMs: number, pauses: TimeEntryPause[]): number {
  return Math.round(((endMs - startMs) / 1000 - netSeconds(startMs, endMs, pauses)) / 60);
}

type Piece = {
  kind: ReportLocationKind;
  startMs: number;
  endMs: number;
  seconds: number;
  segment: ReportSegmentRow | null;
};

function emptySeconds(): Record<ReportLocationKind, number> {
  return { oficina: 0, home_office: 0, obra: 0, otro: 0, sin_ubicacion: 0 };
}

function toHours(seconds: Record<ReportLocationKind, number>): LocationHours {
  const out = emptySeconds();
  for (const kind of REPORT_LOCATION_KINDS) out[kind] = round2(seconds[kind] / 3600);
  return out;
}

function sumHours(hours: LocationHours): number {
  return round2(REPORT_LOCATION_KINDS.reduce((sum, kind) => sum + hours[kind], 0));
}

/** The pieces of one jornada: its segments, or the whole jornada as "Sin ubicación". */
function piecesOf(entry: ReportEntryRow, now: Date): Piece[] {
  const entryEnd = (entry.endedAt ?? now).getTime();
  if (entry.segments.length === 0) {
    const startMs = entry.startedAt.getTime();
    return [
      {
        kind: "sin_ubicacion",
        startMs,
        endMs: entryEnd,
        seconds: netSeconds(startMs, entryEnd, entry.pauses),
        segment: null,
      },
    ];
  }
  return [...entry.segments]
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
    .map((segment) => {
      const startMs = segment.startedAt.getTime();
      const endMs = (segment.endedAt ?? new Date(Math.max(entryEnd, startMs))).getTime();
      return { kind: segment.kind, startMs, endMs, seconds: netSeconds(startMs, endMs, entry.pauses), segment };
    });
}

function matchesKind(piece: Piece, filter: LocationReportFilters["kind"]): boolean {
  return filter === null || piece.kind === filter;
}

function siteKey(segment: ReportSegmentRow): { key: string; name: string } | null {
  if (segment.kind !== "oficina" && segment.kind !== "obra") return null;
  const key = segment.siteId ?? segment.projectId ?? `${segment.kind}:sin-sitio`;
  const name = segment.siteName ?? segment.projectName ?? (segment.kind === "oficina" ? "Oficina sin sitio" : "Obra sin proyecto");
  return { key, name };
}

/** The report of `entries` (already limited to the filters' dates, person and área) under `filters`. */
export function buildLocationReport(entries: ReportEntryRow[], filters: LocationReportFilters, now: Date): LocationReport {
  const total = emptySeconds();
  const days = new Map<string, Record<ReportLocationKind, number>>();
  for (const date of datesInRange(filters.from, filters.to)) days.set(date, emptySeconds());
  const persons = new Map<
    string,
    { name: string; seconds: Record<ReportLocationKind, number>; onSite: Set<string> }
  >();
  const sites = new Map<
    string,
    { siteId: string | null; projectId: string | null; name: string; seconds: number; people: Set<string> }
  >();
  let withoutLocation = 0;

  for (const entry of entries) {
    if (entry.workDate < filters.from || entry.workDate > filters.to) continue;
    const pieces = piecesOf(entry, now).filter((piece) => matchesKind(piece, filters.kind));
    if (pieces.length === 0) continue;
    if (entry.segments.length === 0) withoutLocation += 1;

    const person = persons.get(entry.staffId) ?? { name: entry.staffName, seconds: emptySeconds(), onSite: new Set<string>() };
    persons.set(entry.staffId, person);
    const day = days.get(entry.workDate) ?? emptySeconds();
    days.set(entry.workDate, day);

    for (const piece of pieces) {
      total[piece.kind] += piece.seconds;
      day[piece.kind] += piece.seconds;
      person.seconds[piece.kind] += piece.seconds;
      if ((piece.kind === "oficina" || piece.kind === "obra") && piece.seconds > 0) person.onSite.add(entry.workDate);
      const site = piece.segment ? siteKey(piece.segment) : null;
      if (site && piece.segment) {
        const row = sites.get(site.key) ?? {
          siteId: piece.segment.siteId,
          projectId: piece.segment.projectId,
          name: site.name,
          seconds: 0,
          people: new Set<string>(),
        };
        row.seconds += piece.seconds;
        row.people.add(entry.staffId);
        sites.set(site.key, row);
      }
    }
  }

  const byKind = toHours(total);
  return {
    totalHours: sumHours(byKind),
    byKind,
    withoutLocation,
    byDay: [...days.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, seconds]) => ({ date, hours: toHours(seconds) })),
    byPerson: [...persons.entries()]
      .map(([staffId, p]) => ({ staffId, name: p.name, hours: toHours(p.seconds), daysOnSite: p.onSite.size }))
      .sort((a, b) => sumHours(b.hours) - sumHours(a.hours) || a.name.localeCompare(b.name, "es-MX")),
    bySite: [...sites.values()]
      .map((s) => ({ siteId: s.siteId, projectId: s.projectId, name: s.name, hours: round2(s.seconds / 3600), people: s.people.size }))
      .sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name, "es-MX")),
  };
}

/** Total hours of a `LocationHours`. */
export function totalOf(hours: LocationHours): number {
  return sumHours(hours);
}

/** Share of `part` in `total` as a whole percentage; 0 when there is no total. */
export function percentOf(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/** Label of a segment: the site, the project or the free text. */
export function segmentLabel(segment: ReportSegmentRow): string | null {
  if (segment.kind === "otro") return segment.otherLabel?.trim() || null;
  return segment.siteName ?? segment.projectName ?? null;
}

/** The detail drawer of one person-day (the entries of that person and date). */
export function buildPersonDay(entries: ReportEntryRow[], staffId: string, date: string, now: Date): PersonDayDetail {
  const mine = entries.filter((e) => e.staffId === staffId && e.workDate === date).sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  const result: PersonDayDetail = { staffId, name: mine[0]?.staffName ?? "", date, totalHours: 0, entries: [] };
  for (const entry of mine) {
    const pieces = piecesOf(entry, now);
    const entrySeconds = pieces.reduce((sum, p) => sum + p.seconds, 0);
    result.entries.push({
      entryId: entry.entryId,
      startedAt: entry.startedAt.toISOString(),
      endedAt: entry.endedAt?.toISOString() ?? null,
      source: entry.source,
      pauseMinutes: pausedMinutes(entry.startedAt.getTime(), (entry.endedAt ?? now).getTime(), entry.pauses),
      hours: round2(entrySeconds / 3600),
      segments: pieces.flatMap((piece) =>
        piece.segment
          ? [
              {
                id: piece.segment.id,
                startedAt: piece.segment.startedAt.toISOString(),
                endedAt: piece.segment.endedAt?.toISOString() ?? null,
                locationKind: piece.segment.kind,
                label: segmentLabel(piece.segment),
                verification: piece.segment.verification,
                source: piece.segment.source,
                pauseMinutes: pausedMinutes(piece.startMs, piece.endMs, entry.pauses),
                hours: round2(piece.seconds / 3600),
              },
            ]
          : [],
      ),
    });
  }
  result.totalHours = round2(result.entries.reduce((sum, e) => sum + e.hours, 0));
  return result;
}

/** Columns of the location CSV, in order. */
export const LOCATION_CSV_COLUMNS = [
  "persona",
  "fecha",
  "entrada",
  "salida",
  "ubicacion",
  "sitio_o_proyecto",
  "otro",
  "verificacion",
  "origen",
  "pausas_min",
  "horas",
];

const VERIFICATION_CSV: Record<LocationVerification, string> = {
  sin_verificar: "sin verificar",
  dentro: "dentro",
  fuera: "fuera",
};

/**
 * The CSV of the report: one line per segment (one per jornada without
 * location), so the `horas` column adds up to the report total. Formula
 * leading cells are escaped by `buildCsv`.
 */
export function locationReportCsv(
  entries: ReportEntryRow[],
  filters: LocationReportFilters,
  now: Date,
  hhmm: (at: Date) => string,
): string {
  const rows: Array<Array<string | number>> = [];
  const ordered = [...entries].sort(
    (a, b) => a.staffName.localeCompare(b.staffName, "es-MX") || a.startedAt.getTime() - b.startedAt.getTime(),
  );
  for (const entry of ordered) {
    if (entry.workDate < filters.from || entry.workDate > filters.to) continue;
    for (const piece of piecesOf(entry, now)) {
      if (!matchesKind(piece, filters.kind)) continue;
      const segment = piece.segment;
      rows.push([
        entry.staffName,
        entry.workDate,
        hhmm(new Date(piece.startMs)),
        segment?.endedAt || entry.endedAt ? hhmm(new Date(piece.endMs)) : "",
        REPORT_LOCATION_LABEL[piece.kind],
        segment ? (segment.kind === "otro" ? "" : (segment.siteName ?? segment.projectName ?? "")) : "",
        segment?.kind === "otro" ? (segment.otherLabel ?? "") : "",
        segment ? VERIFICATION_CSV[segment.verification] : "",
        segment?.source ?? entry.source,
        pausedMinutes(piece.startMs, piece.endMs, entry.pauses),
        Math.round((piece.seconds / 3600) * 100) / 100,
      ]);
    }
  }
  return buildCsv(LOCATION_CSV_COLUMNS, rows);
}
