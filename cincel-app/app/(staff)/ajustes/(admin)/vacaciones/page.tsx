import { VacacionesClient } from "@/components/ajustes/VacacionesClient";
import { AJUSTES_SEGMENT_CAPABILITY } from "@/lib/auth/ajustes-segments";
import { requirePageCapability } from "@/lib/auth/session";
import { loadAjustesVacaciones } from "@/lib/loaders/ajustes-vacaciones";
import { Hydrate } from "@/lib/query/hydrate";
import { qk } from "@/lib/query/keys";
import { ajustesVacacionesOptions } from "@/lib/query/options/ajustes";
import { getQueryClient, prefetch } from "@/lib/query/server";

export const dynamic = "force-dynamic";

/**
 * Ajustes › Vacaciones (#1192): policy, absence types, holidays and balances.
 * `canDecideVacations`, checked by the segment layout, here and by every
 * action. Prefetches `qk.ajustes.page('vacaciones')` and the holidays of its
 * year, so the client makes no call on mount.
 */
export default async function AjustesVacacionesPage() {
  const user = await requirePageCapability(AJUSTES_SEGMENT_CAPABILITY.vacaciones);
  const qc = getQueryClient();
  await prefetch(qc, ajustesVacacionesOptions(), () => loadAjustesVacaciones(user));
  const data = qc.getQueryData<Awaited<ReturnType<typeof loadAjustesVacaciones>>>(qk.ajustes.page("vacaciones"));
  if (data) qc.setQueryData(qk.vacations.holidays(data.holidaysYear), data.holidays);

  return (
    <Hydrate qc={qc}>
      <VacacionesClient />
    </Hydrate>
  );
}
