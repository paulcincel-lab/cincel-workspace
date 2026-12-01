import { notFound, redirect } from "next/navigation";

import { UbicacionesScreen } from "@/components/personas/UbicacionesView";
import { requireCapabilityUser } from "@/lib/auth/session";
import { loadLocationReportFor, loadLocationReportOptions, canViewLocationReport } from "@/lib/loaders/ubicaciones";
import { loadPersonasCounts } from "@/lib/loaders/personas";
import { Hydrate } from "@/lib/query/hydrate";
import { STALE, qk } from "@/lib/query/keys";
import { getQueryClient, prefetch } from "@/lib/query/server";
import { localDate } from "@/lib/time-tracking/local-time";
import { parseLocationFilters, toReportFilters } from "@/lib/time-tracking/location-report-filters";

/**
 * `/personas/ubicaciones` (#1193): the Ubicaciones report, for administración
 * and Dirección (`canViewTeamHours`); 404 for anyone else. Prefetches the
 * report of the URL's filters, the filter options and the tab counts with
 * their loaders, which re-check the permission.
 */
export default async function PersonasUbicacionesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  let user: Awaited<ReturnType<typeof requireCapabilityUser>>;
  try {
    user = await requireCapabilityUser();
  } catch {
    redirect("/login");
  }
  if (!canViewLocationReport(user)) notFound();

  const params = await searchParams;
  const first = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value) ?? null;
  };
  const filters = toReportFilters(parseLocationFilters({ get: first }, localDate(new Date())));

  const qc = getQueryClient();
  await Promise.all([
    prefetch(qc, { queryKey: qk.horario.locationReport(filters), staleTime: STALE.screen }, () =>
      loadLocationReportFor(user, filters),
    ),
    prefetch(qc, { queryKey: qk.horario.locationOptions(), staleTime: STALE.catalog }, () =>
      loadLocationReportOptions(user),
    ),
    prefetch(qc, { queryKey: qk.personas.counts(), staleTime: STALE.screen }, () => loadPersonasCounts(user)),
  ]);

  return (
    <Hydrate qc={qc}>
      <UbicacionesScreen />
    </Hydrate>
  );
}
