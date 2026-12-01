import { notFound } from "next/navigation";

import { MiConsumoClient } from "@/components/ajustes/MiConsumoClient";
import { requireCapabilityUser } from "@/lib/auth/session";
import { loadMiConsumo } from "@/lib/loaders/consumo-visibilidad";
import { monthPeriod } from "@/lib/metering/mi-consumo";
import { Hydrate } from "@/lib/query/hydrate";
import { miConsumoOptions } from "@/lib/query/options/consumo-visibilidad";
import { getQueryClient, prefetch } from "@/lib/query/server";
import { localDate } from "@/lib/time-tracking/local-time";

export const dynamic = "force-dynamic";

/**
 * Ajustes › Personal › Mi consumo (#1190): the signed-in person's own token
 * usage. The loader resolves `canSeeOwnUsage` (the same resolver as the menu
 * item and the action) and returns null when the policy does not allow it:
 * the page is then a 404, with no "ask for access" state.
 */
export default async function AjustesMiConsumoPage() {
  const user = await requireCapabilityUser();
  const period = monthPeriod(localDate(new Date()));
  const data = await loadMiConsumo(user);
  if (!data) notFound();

  const qc = getQueryClient();
  await prefetch(qc, miConsumoOptions(period), async () => data);

  return (
    <Hydrate qc={qc}>
      <MiConsumoClient period={period} />
    </Hydrate>
  );
}
