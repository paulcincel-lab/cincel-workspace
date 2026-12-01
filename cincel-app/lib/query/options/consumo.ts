import { queryOptions } from "@tanstack/react-query";

import { getConsumoPersona, getConsumoReport } from "@/lib/actions/page-data/consumo-actions";
import { qk } from "@/lib/query/keys";
import type { ConsumoFilters, ConsumoPersonDetail, ConsumoReport } from "@/lib/metering/usage-report";

/**
 * `queryOptions` of Ajustes › Consumo (#1189). The report is keyed by the
 * resolved filters, so each URL has its own entry; the page prefetches it on
 * the server and the client makes no call on mount. Usage changes hourly
 * (the `sync-metering` job), so five minutes is fresh enough.
 */
const STALE_CONSUMO = 5 * 60_000;

export function consumoReportOptions(filters: ConsumoFilters) {
  return queryOptions<ConsumoReport>({
    queryKey: [...qk.consumo.all, "report", filters] as const,
    queryFn: () => getConsumoReport(filters),
    staleTime: STALE_CONSUMO,
  });
}

export function consumoPersonaOptions(staffId: string, filters: ConsumoFilters) {
  return queryOptions<ConsumoPersonDetail>({
    queryKey: [...qk.consumo.all, "persona", staffId, filters] as const,
    queryFn: () => getConsumoPersona({ staffId, filters }),
    staleTime: STALE_CONSUMO,
  });
}
