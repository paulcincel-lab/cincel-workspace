import { queryOptions } from "@tanstack/react-query";

import { getMiConsumoPageData, getUsageVisibilityPageData } from "@/lib/actions/page-data/mi-consumo-actions";
import type { MiConsumoData } from "@/lib/metering/mi-consumo";
import type { MeteringPeriod } from "@/lib/metering/types";
import type { UsageVisibilityPageData } from "@/lib/metering/visibility-settings";
import { STALE, qk } from "@/lib/query/keys";

/** The visibility policy and the per-person overrides (Ajustes › Consumo). */
export function usageVisibilityOptions() {
  return queryOptions<UsageVisibilityPageData>({
    queryKey: qk.consumo.visibility(),
    queryFn: () => getUsageVisibilityPageData({}),
    staleTime: STALE.ajustes,
  });
}

/** The signed-in person's own usage of a month; the key never carries a staff id. */
export function miConsumoOptions(period: MeteringPeriod) {
  return queryOptions<MiConsumoData | null>({
    queryKey: qk.consumo.mine(period),
    queryFn: () => getMiConsumoPageData({}),
    staleTime: STALE.screen,
  });
}
