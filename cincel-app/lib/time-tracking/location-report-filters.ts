/**
 * URL state of Personas › Ubicaciones (#1193): `?periodo=`, `?persona=`,
 * `?area=` and `?ubicacion=`. The page prefetches the report for the filters
 * its URL holds and the client derives the same filters from
 * `useSearchParams`, so a filter change is a URL change and a new query key.
 * Pure and client-safe.
 */
import { addDays, mondayOf } from "@/lib/time-tracking/local-time";
import type { LocationReportFilters } from "@/lib/types/work-location";

export const PERIODO_PARAM = "periodo";
export const PERSONA_FILTER_PARAM = "persona";
export const AREA_FILTER_PARAM = "area";
export const UBICACION_PARAM = "ubicacion";

export type ReportPeriod = "esta-semana" | "semana-pasada" | "este-mes" | "mes-pasado";

export const REPORT_PERIODS: ReadonlyArray<{ value: ReportPeriod; label: string }> = [
  { value: "esta-semana", label: "Esta semana" },
  { value: "semana-pasada", label: "Semana pasada" },
  { value: "este-mes", label: "Este mes" },
  { value: "mes-pasado", label: "Mes pasado" },
];

export const DEFAULT_REPORT_PERIOD: ReportPeriod = "esta-semana";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = ["oficina", "home_office", "obra", "otro", "sin_ubicacion"] as const;

function monthStart(date: string): string {
  return `${date.slice(0, 8)}01`;
}

function lastDayOfMonth(date: string): string {
  const [y, m] = date.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** The `[from, to]` dates of a period, relative to `today` (`YYYY-MM-DD`, local). Current periods end today. */
export function periodRange(period: ReportPeriod, today: string): { from: string; to: string } {
  switch (period) {
    case "semana-pasada": {
      const monday = addDays(mondayOf(today), -7);
      return { from: monday, to: addDays(monday, 6) };
    }
    case "este-mes":
      return { from: monthStart(today), to: today };
    case "mes-pasado": {
      const lastOfPrevious = addDays(monthStart(today), -1);
      return { from: monthStart(lastOfPrevious), to: lastDayOfMonth(lastOfPrevious) };
    }
    default:
      return { from: mondayOf(today), to: today };
  }
}

type Params = { get(name: string): string | null };

/** The filters of the URL's params; unknown values fall back to the defaults. */
export function parseLocationFilters(params: Params, today: string): LocationReportFilters & { period: ReportPeriod } {
  const rawPeriod = params.get(PERIODO_PARAM);
  const period = REPORT_PERIODS.find((p) => p.value === rawPeriod)?.value ?? DEFAULT_REPORT_PERIOD;
  const persona = params.get(PERSONA_FILTER_PARAM);
  const area = params.get(AREA_FILTER_PARAM);
  const kind = params.get(UBICACION_PARAM);
  return {
    ...periodRange(period, today),
    period,
    staffId: persona && UUID_RE.test(persona) ? persona : null,
    areaId: area && UUID_RE.test(area) ? area : null,
    kind: (KINDS as readonly string[]).includes(kind ?? "") ? (kind as LocationReportFilters["kind"]) : null,
  };
}

/** The report filters without the period label, as the query key and the actions take them. */
export function toReportFilters(f: LocationReportFilters & { period?: ReportPeriod }): LocationReportFilters {
  return { from: f.from, to: f.to, staffId: f.staffId, areaId: f.areaId, kind: f.kind };
}

/** The export href of the filters (`/api/horario/export?vista=ubicaciones&…`). */
export function locationExportHref(f: LocationReportFilters): string {
  const q = new URLSearchParams({ vista: "ubicaciones", from: f.from, to: f.to });
  if (f.staffId) q.set("staffId", f.staffId);
  if (f.areaId) q.set("areaId", f.areaId);
  if (f.kind) q.set("kind", f.kind);
  return `/api/horario/export?${q.toString()}`;
}
