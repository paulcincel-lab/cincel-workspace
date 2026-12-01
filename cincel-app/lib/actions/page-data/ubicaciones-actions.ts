"use server";

import { z } from "zod";

import { requireCapabilityUser } from "@/lib/auth/session";
import {
  loadLocationPersonDay,
  loadLocationReportFor,
  loadLocationReportOptions,
} from "@/lib/loaders/ubicaciones";
import { LocationReportFiltersSchema, PersonDayInputSchema } from "@/lib/time-tracking/location-report";
import type { LocationReport } from "@/lib/types/work-location";
import type { LocationReportOptions, PersonDayDetail } from "@/lib/types/work-location-report";
import { parseInput } from "@/lib/validation/project-flow";

/**
 * Personas › Ubicaciones page data (#1193), one per `qk.horario` key. Each
 * one parses its input, requires a staff session and hands the viewer to its
 * loader, which re-checks `canViewTeamHours` (FORBIDDEN otherwise).
 * Read-only: no revalidation, no writes.
 */

/** `qk.horario.locationReport(filters)`. */
export async function getLocationReportAction(input: z.input<typeof LocationReportFiltersSchema>): Promise<LocationReport> {
  const parsed = parseInput(LocationReportFiltersSchema, input);
  return loadLocationReportFor(await requireCapabilityUser(), parsed);
}

/** `qk.horario.locationOptions()`: the people and puestos of the filters. */
export async function getLocationReportOptionsAction(): Promise<LocationReportOptions> {
  return loadLocationReportOptions(await requireCapabilityUser());
}

/** `qk.horario.personDay(staffId, date)`: the segment timeline of a person-day. */
export async function getLocationPersonDayAction(input: z.input<typeof PersonDayInputSchema>): Promise<PersonDayDetail> {
  const parsed = parseInput(PersonDayInputSchema, input);
  return loadLocationPersonDay(await requireCapabilityUser(), parsed);
}
