import { ConsumoClient } from "@/components/ajustes/ConsumoClient";
import { canViewUsage } from "@/lib/auth/permissions";
import { requirePageCapability } from "@/lib/auth/session";
import { loadConsumoReport } from "@/lib/loaders/consumo";
import { parseConsumoFilters } from "@/lib/metering/usage-report";
import { Hydrate } from "@/lib/query/hydrate";
import { consumoReportOptions } from "@/lib/query/options/consumo";
import { getQueryClient, prefetch } from "@/lib/query/server";
import { CONSUMO_SECTIONS } from "@/lib/shell/settings-sections/consumo";
import { visibleSettingsSections } from "@/lib/shell/settings-sections/visible";
import { localDate } from "@/lib/time-tracking/local-time";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function firstValues(params: SearchParams): URLSearchParams {
  const out = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (first !== undefined) out.set(key, first);
  }
  return out;
}

/**
 * Ajustes › Consumo (#1189): usage metering for `canViewUsage`. The segment
 * layout guards it and the page repeats the check because it loads the
 * report. The filters live in the URL (`periodo`, `desde`, `hasta`,
 * `persona`, `funcion`, `modelo`); the page prefetches the report of those
 * filters (SQL aggregation over `usage_daily`) and hydrates it, so the
 * sections make no call on mount.
 */
export default async function AjustesConsumoPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePageCapability(canViewUsage);
  const filters = parseConsumoFilters(firstValues(await searchParams), localDate(new Date()));
  const sections = visibleSettingsSections(CONSUMO_SECTIONS, user);
  const qc = getQueryClient();
  await prefetch(qc, consumoReportOptions(filters), () => loadConsumoReport(user, filters));

  return (
    <Hydrate qc={qc}>
      <ConsumoClient>
        {sections.map(({ name, Component }) => (
          <Component key={name} />
        ))}
      </ConsumoClient>
    </Hydrate>
  );
}
