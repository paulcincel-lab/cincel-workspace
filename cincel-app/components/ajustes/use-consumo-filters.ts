"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";

import {
  consumoFiltersToSearch,
  parseConsumoFilters,
  resolveConsumoPeriod,
  type ConsumoFilters,
  type ConsumoPeriodKey,
} from "@/lib/metering/usage-report";
import { localDate } from "@/lib/time-tracking/local-time";

/** What a control of the filter bar can change. */
export type ConsumoFilterPatch = Partial<Pick<ConsumoFilters, "staffId" | "feature" | "model">> & {
  periodo?: ConsumoPeriodKey;
  from?: string;
  to?: string;
};

/**
 * The filters of Ajustes › Consumo. They live in the URL (`?periodo=…&persona=…`),
 * so a link keeps them; the page prefetches the report of the same filters on
 * the server. The setter writes the URL with `router.replace`.
 */
export function useConsumoFilters(): [ConsumoFilters, (patch: ConsumoFilterPatch) => void] {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const [today] = useState(() => localDate(new Date()));
  const search = searchParams?.toString() ?? "";
  const filters = useMemo(() => parseConsumoFilters(new URLSearchParams(search), today), [search, today]);

  const setFilters = useCallback(
    (patch: ConsumoFilterPatch) => {
      const merged: ConsumoFilters = { ...filters, ...patch };
      if (patch.periodo && patch.periodo !== "personalizado") {
        Object.assign(merged, resolveConsumoPeriod(patch.periodo, today));
      } else if (patch.from !== undefined || patch.to !== undefined) {
        merged.periodo = "personalizado";
      }
      if (merged.to < merged.from) merged.to = merged.from;
      const next = consumoFiltersToSearch(merged);
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
    },
    [filters, pathname, router, today],
  );

  return [filters, setFilters];
}
