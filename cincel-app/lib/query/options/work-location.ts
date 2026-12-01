import { queryOptions } from "@tanstack/react-query";

import { fetchMySegmentsAction, fetchWorkLocationPickerAction } from "@/lib/actions/time-tracking-actions";
import { qk, STALE } from "@/lib/query/keys";
import type { MyDaySegments, WorkLocationPickerData } from "@/lib/types/work-location";

/**
 * Queries of the work location of a jornada (#1193). The picker data (policy,
 * places, default) changes rarely: catalog staleness. The segments of a day
 * are the signed-in person's own; the clock writes invalidate them.
 */
export function workLocationPickerOptions() {
  return queryOptions<WorkLocationPickerData>({
    queryKey: qk.horario.picker(),
    queryFn: () => fetchWorkLocationPickerAction(),
    staleTime: STALE.catalog,
  });
}

export function mySegmentsOptions(date: string) {
  return queryOptions<MyDaySegments>({
    queryKey: qk.horario.segments(date),
    queryFn: () => fetchMySegmentsAction({ date }),
    staleTime: STALE.screen,
  });
}
