import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import {
  getLocationPersonDayAction,
  getLocationReportAction,
  getLocationReportOptionsAction,
} from "@/lib/actions/page-data/ubicaciones-actions";
import { STALE, qk } from "@/lib/query/keys";
import type { LocationReport, LocationReportFilters } from "@/lib/types/work-location";
import type { LocationReportOptions, PersonDayDetail } from "@/lib/types/work-location-report";

/**
 * `queryOptions` of Personas › Ubicaciones (#1193), 30 s stale; the filter
 * options 5 min. The page prefetches the same keys with the loaders in
 * `lib/loaders/ubicaciones.ts`. The query functions only read.
 */

export function locationReportOptions(filters: LocationReportFilters) {
  return queryOptions<LocationReport>({
    queryKey: qk.horario.locationReport(filters),
    queryFn: () => getLocationReportAction(filters),
    staleTime: STALE.screen,
    placeholderData: keepPreviousData,
  });
}

export function locationReportFilterOptions() {
  return queryOptions<LocationReportOptions>({
    queryKey: qk.horario.locationOptions(),
    queryFn: () => getLocationReportOptionsAction(),
    staleTime: STALE.catalog,
  });
}

/** The person-day drawer; read when it opens. */
export function locationPersonDayOptions(staffId: string, date: string) {
  return queryOptions<PersonDayDetail>({
    queryKey: qk.horario.personDay(staffId, date),
    queryFn: () => getLocationPersonDayAction({ staffId, date }),
    staleTime: STALE.screen,
  });
}
