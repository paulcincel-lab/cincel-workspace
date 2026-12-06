import { notFound } from "next/navigation";

import { PersonasEquipoScreen } from "@/components/personas/EquipoView";
import { PersonasOverviewView } from "@/components/talentos/PersonasOverviewView";
import { resolveTeamCapabilities } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { loadPersonasCounts, loadPersonasEquipo } from "@/lib/loaders/personas";
import { loadPersonasOverview } from "@/lib/loaders/talentos-v2";
import { PERSONAS_V2_ENABLED } from "@/lib/personas-v2/flags";
import { parsePersonasFilters } from "@/lib/personas-v2/url";
import { personasOverviewOptions } from "@/lib/query/options/talentos-v2";
import { Hydrate } from "@/lib/query/hydrate";
import { STALE, qk } from "@/lib/query/keys";
import { getQueryClient, prefetch } from "@/lib/query/server";

/**
 * `/personas` (redesign FE §3.6): the Equipo tab in the new shell. Auth:
 * `team.canViewTeam`. Prefetches `personas.equipo()` and `personas.counts()`
 * with their loaders (Query Migration 6), which already strip hours, admin
 * tasks and owner-only data, and hands them to the client cache.
 */
export default async function PersonasEquipoPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
} = {}) {
  const user = await requireCapabilityUser();
  if (!resolveTeamCapabilities(user).canViewTeam) notFound();

  const qc = getQueryClient();
  await prefetch(qc, { queryKey: qk.personas.equipo(), staleTime: STALE.screen }, () => loadPersonasEquipo(user));
  // Talentos v2 (D10): the overview of slide 11, one experience (no Estilos).
  const filters = PERSONAS_V2_ENABLED ? parsePersonasFilters((await searchParams) ?? {}) : null;
  if (filters) await prefetch(qc, personasOverviewOptions(filters), () => loadPersonasOverview(user, filters));
  // The Equipo count is the active team the page just listed: no second COUNT.
  const equipo = qc.getQueryData<Awaited<ReturnType<typeof loadPersonasEquipo>>>(qk.personas.equipo());
  await prefetch(qc, { queryKey: qk.personas.counts(), staleTime: STALE.screen }, () =>
    loadPersonasCounts(user, equipo ? { activeStaff: equipo.people.length } : {}),
  );

  if (filters) {
    return (
      <Hydrate qc={qc}>
        <PersonasOverviewView filters={filters} />
      </Hydrate>
    );
  }

  return (
    <Hydrate qc={qc}>
      <PersonasEquipoScreen />
    </Hydrate>
  );
}
