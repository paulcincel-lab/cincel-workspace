/**
 * Types of the Personas › Ubicaciones report detail (#1193). Plain types,
 * client-safe. The report itself (`LocationReport`) is in `./work-location`.
 */
import type { LocationVerification, WorkLocationKind, WorkSegmentSource } from "@/lib/types/work-location";

/** One segment of a person-day with its net hours (pauses inside it removed). */
export type PersonDaySegment = {
  id: string;
  startedAt: string;
  endedAt: string | null;
  locationKind: WorkLocationKind;
  /** Site, project or free-text name; null when the segment has none. */
  label: string | null;
  verification: LocationVerification;
  source: WorkSegmentSource;
  pauseMinutes: number;
  hours: number;
};

/** One jornada of the day: its segment timeline. `segments` is empty for "Sin ubicación". */
export type PersonDayEntry = {
  entryId: string;
  startedAt: string;
  endedAt: string | null;
  source: WorkSegmentSource;
  pauseMinutes: number;
  /** Net hours of the whole jornada. */
  hours: number;
  segments: PersonDaySegment[];
};

/** The detail drawer of a person-day. */
export type PersonDayDetail = {
  staffId: string;
  name: string;
  date: string;
  totalHours: number;
  entries: PersonDayEntry[];
};

/** Filter options of the report: the people with jornadas and the puestos ("Área"). */
export type LocationReportOptions = {
  people: Array<{ id: string; name: string }>;
  areas: Array<{ id: string; name: string }>;
};
