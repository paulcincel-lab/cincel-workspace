import { queryOptions } from "@tanstack/react-query";

import { fetchUsageLimitsAction } from "@/lib/actions/usage-limits-actions";
import type { UsageLimitsPageData } from "@/lib/metering/limits-settings";
import { STALE, qk } from "@/lib/query/keys";

/** Ajustes › Consumo › Alertas (#1191). The page prefetches it with the loader's data. */
export function usageLimitsOptions() {
  return queryOptions<UsageLimitsPageData>({
    queryKey: qk.consumo.limits(),
    queryFn: () => fetchUsageLimitsAction(),
    staleTime: STALE.screen,
  });
}
