/**
 * Repository of the Ubicación de la jornada tables (#1193):
 * `time_entry_segments`, `work_sites` and `staff_work_defaults`.
 * Authorization is checked by the actions (`canViewTeamHours` or
 * `canViewLocations` for other people's rows).
 *
 * Stubs (#1193 owns the bodies): reads return safe empty defaults, writes
 * return `{ ok: false, error: "NOT_IMPLEMENTED" }`.
 */
import { notImplementedResult, stubDefault, type NotImplementedResult } from "@/lib/stubs";
import type {
  LocationReport,
  LocationReportFilters,
  StaffWorkDefaults,
  TimeEntrySegment,
  WorkSite,
} from "@/lib/types/work-location";

/** The segments of some time entries, oldest first. */
export async function listSegments(timeEntryIds: string[]): Promise<TimeEntrySegment[]> {
  return stubDefault([], timeEntryIds);
}

/** Opens a segment; the database allows one open segment per entry. */
export async function openSegment(
  input: Omit<TimeEntrySegment, "id" | "endedAt">,
): Promise<NotImplementedResult> {
  return notImplementedResult(input);
}

/** Closes the open segment of an entry at `endedAt`. */
export async function closeOpenSegmentOf(timeEntryId: string, endedAt: string): Promise<NotImplementedResult> {
  return notImplementedResult(timeEntryId, endedAt);
}

/** The report behind the "Ubicaciones" tab. */
export async function loadLocationReport(filters: LocationReportFilters): Promise<LocationReport> {
  return stubDefault(
    {
      totalHours: 0,
      byKind: { oficina: 0, home_office: 0, obra: 0, otro: 0, sin_ubicacion: 0 },
      withoutLocation: 0,
      byDay: [],
      byPerson: [],
      bySite: [],
    },
    filters,
  );
}

export async function listWorkSites(options: { activeOnly?: boolean } = {}): Promise<WorkSite[]> {
  return stubDefault([], options);
}

export async function upsertWorkSite(input: Omit<WorkSite, "id"> & { id?: string }): Promise<NotImplementedResult> {
  return notImplementedResult(input);
}

export async function getStaffWorkDefaults(staffId: string): Promise<StaffWorkDefaults | null> {
  return stubDefault(null, staffId);
}

export async function listStaffWorkDefaults(): Promise<StaffWorkDefaults[]> {
  return stubDefault([]);
}

export async function upsertStaffWorkDefaults(input: StaffWorkDefaults): Promise<NotImplementedResult> {
  return notImplementedResult(input);
}
