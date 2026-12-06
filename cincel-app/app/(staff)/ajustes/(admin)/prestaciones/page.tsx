import { PrestacionesClient } from "@/components/talentos/PrestacionesClient";
import { AJUSTES_SEGMENT_CAPABILITY } from "@/lib/auth/ajustes-segments";
import { requirePageCapability } from "@/lib/auth/session";
import { loadBeneficiosCatalog } from "@/lib/loaders/talentos-v2";
import { Hydrate } from "@/lib/query/hydrate";
import { beneficiosCatalogOptions } from "@/lib/query/options/talentos-v2";
import { getQueryClient, prefetch } from "@/lib/query/server";

export const dynamic = "force-dynamic";

/**
 * Ajustes › Prestaciones (#1286): the Bienestar Cincel catalog. `canManagePeople`
 * (behind the Talentos v2 flag), checked by the segment layout and here.
 * Prefetches `qk.personas.beneficios()`, so the client makes no call on mount.
 */
export default async function AjustesPrestacionesPage() {
  const user = await requirePageCapability(AJUSTES_SEGMENT_CAPABILITY.prestaciones);
  const qc = getQueryClient();
  await prefetch(qc, beneficiosCatalogOptions(), () => loadBeneficiosCatalog(user));

  return (
    <Hydrate qc={qc}>
      <PrestacionesClient />
    </Hydrate>
  );
}
