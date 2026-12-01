/**
 * Ubicación de la jornada contracts (#1193): where each person works, the
 * segments of a jornada, sites and defaults. Plain types, client-safe. A
 * person's coordinates are never stored: only `dentro | fuera | sin_verificar`.
 */

export type WorkLocationKind = "oficina" | "home_office" | "obra" | "otro";

export const WORK_LOCATION_KINDS: readonly WorkLocationKind[] = ["oficina", "home_office", "obra", "otro"];

export const WORK_LOCATION_LABEL: Record<WorkLocationKind, string> = {
  oficina: "Oficina",
  home_office: "Home office",
  obra: "Obra",
  otro: "Otro",
};

export type LocationVerification = "sin_verificar" | "dentro" | "fuera";
export type WorkSiteKind = "oficina" | "obra";
export type WorkSegmentSource = "sidebar" | "login" | "assistant" | "auto_close";

export type WorkSite = {
  id: string;
  name: string;
  address: string | null;
  kind: WorkSiteKind;
  projectId: string | null;
  radiusM: number;
  /** The site's own coordinates, for the radius check. */
  lat: number | null;
  lng: number | null;
  active: boolean;
};

/** One stretch of a jornada at one location. `endedAt` is null while it is open. */
export type TimeEntrySegment = {
  id: string;
  timeEntryId: string;
  startedAt: string;
  endedAt: string | null;
  locationKind: WorkLocationKind;
  siteId: string | null;
  projectId: string | null;
  otherLabel: string | null;
  verification: LocationVerification;
  source: WorkSegmentSource;
};

/** The answer to "¿Dónde trabajas hoy?". `siteId` for oficina, `projectId` for obra, `otherLabel` for otro. */
export type WorkLocationChoice = {
  kind: WorkLocationKind;
  siteId?: string | null;
  projectId?: string | null;
  otherLabel?: string | null;
  verification?: LocationVerification;
};

export type StaffWorkDefaults = {
  staffId: string;
  defaultKind: WorkLocationKind | null;
  defaultSiteId: string | null;
  /** Days over the limit are flagged in the report; nothing is blocked. */
  homeOfficeDaysPerWeek: number | null;
};

/** Filters of the "Ubicaciones" report. */
export type LocationReportFilters = {
  from: string;
  to: string;
  staffId: string | null;
  areaId: string | null;
  kind: WorkLocationKind | "sin_ubicacion" | null;
};

/** Hours (net of pauses) per location kind. */
export type LocationHours = Record<WorkLocationKind | "sin_ubicacion", number>;

export type LocationReport = {
  totalHours: number;
  byKind: LocationHours;
  /** Jornadas without a location (flagged). */
  withoutLocation: number;
  byDay: Array<{ date: string; hours: LocationHours }>;
  byPerson: Array<{ staffId: string; name: string; hours: LocationHours; daysOnSite: number }>;
  bySite: Array<{ siteId: string | null; projectId: string | null; name: string; hours: number; people: number }>;
};

/** A segment as a report row, with the pauses that fall inside it. */
export type SegmentWithPauses = Pick<TimeEntrySegment, "startedAt" | "endedAt" | "locationKind"> & {
  pauses: Array<{ from: string; to: string | null }>;
};
