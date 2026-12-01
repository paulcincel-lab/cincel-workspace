import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { canViewTeamHours } from "@/lib/auth/permissions";
import { listReportEntries, listReportOptions } from "@/lib/repositories/location-report-repository";
import { localHourMinute } from "@/lib/time-tracking/local-time";
import {
  LocationReportFiltersSchema,
  PersonDayInputSchema,
  buildLocationReport,
  buildPersonDay,
  locationReportCsv,
} from "@/lib/time-tracking/location-report";
import { parseInput } from "@/lib/validation/project-flow";
import type { LocationReport, LocationReportFilters } from "@/lib/types/work-location";
import type { LocationReportOptions, PersonDayDetail } from "@/lib/types/work-location-report";

/**
 * Personas › Ubicaciones loaders (#1193): `(user, input) => data`. Only
 * administración and Dirección (`canViewTeamHours`) see other people's
 * locations; anyone else gets FORBIDDEN. What they return is dehydrated into
 * the page HTML, so a viewer without the permission never reaches the reads.
 */

/** Whether the viewer sees the Ubicaciones tab. */
export function canViewLocationReport(user: AuthenticatedUser): boolean {
  return canViewTeamHours(user);
}

function requireViewer(user: AuthenticatedUser): void {
  if (!canViewLocationReport(user)) throw new Error("FORBIDDEN");
}

/** `horario.locationReport(filters)`. */
export async function loadLocationReportFor(user: AuthenticatedUser, input: LocationReportFilters): Promise<LocationReport> {
  requireViewer(user);
  const filters = parseInput(LocationReportFiltersSchema, input);
  return buildLocationReport(await listReportEntries(filters), filters, new Date());
}

/** The filter options (people and puestos). */
export async function loadLocationReportOptions(user: AuthenticatedUser): Promise<LocationReportOptions> {
  requireViewer(user);
  return listReportOptions();
}

/** The segment timeline of one person-day, for the detail drawer. */
export async function loadLocationPersonDay(
  user: AuthenticatedUser,
  input: { staffId: string; date: string },
): Promise<PersonDayDetail> {
  requireViewer(user);
  const { staffId, date } = parseInput(PersonDayInputSchema, input);
  const entries = await listReportEntries({ from: date, to: date, staffId, areaId: null });
  return buildPersonDay(entries, staffId, date, new Date());
}

/** The CSV of the report (one line per segment), for `/api/horario/export?vista=ubicaciones`. */
export async function loadLocationReportCsv(user: AuthenticatedUser, input: LocationReportFilters): Promise<string> {
  requireViewer(user);
  const filters = parseInput(LocationReportFiltersSchema, input);
  return locationReportCsv(await listReportEntries(filters), filters, new Date(), localHourMinute);
}
