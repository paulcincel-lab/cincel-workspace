/**
 * Repository of the Ubicación de la jornada tables (#1193):
 * `time_entry_segments`, `work_sites` and `staff_work_defaults`.
 * Authorization is checked by the actions (`canViewTeamHours` or
 * `canViewLocations` for other people's rows).
 */
import type {
  LocationReport,
  LocationReportFilters,
  StaffWorkDefaults,
  WorkSite,
} from "@/lib/types/work-location";

// The segments of a jornada live in their own module (#1193).
export {
  closeOpenSegmentOf,
  getSegmentWithOwner,
  listSegments,
  openSegment,
  updateSegmentLocation,
} from "@/lib/repositories/time-entry-segments-repository";

/** The report behind the "Ubicaciones" tab: segment hours minus the pauses inside them, for any filter. */
export async function loadLocationReport(filters: LocationReportFilters): Promise<LocationReport> {
  const { listReportEntries } = await import("@/lib/repositories/location-report-repository");
  const { buildLocationReport } = await import("@/lib/time-tracking/location-report");
  return buildLocationReport(await listReportEntries(filters), filters, new Date());
}

export async function listWorkSites(options: { activeOnly?: boolean } = {}): Promise<WorkSite[]> {
  return (await import("@/lib/repositories/work-site-repository")).listWorkSites(options);
}

export async function upsertWorkSite(input: Omit<WorkSite, "id"> & { id?: string }): Promise<WorkSite> {
  return (await import("@/lib/repositories/work-site-repository")).upsertWorkSite(input);
}

export async function getStaffWorkDefaults(staffId: string): Promise<StaffWorkDefaults | null> {
  return (await import("@/lib/repositories/work-site-repository")).getStaffWorkDefaults(staffId);
}

export async function listStaffWorkDefaults(): Promise<StaffWorkDefaults[]> {
  return (await import("@/lib/repositories/work-site-repository")).listStaffWorkDefaults();
}

export async function upsertStaffWorkDefaults(input: StaffWorkDefaults): Promise<StaffWorkDefaults> {
  return (await import("@/lib/repositories/work-site-repository")).upsertStaffWorkDefaults(input);
}
