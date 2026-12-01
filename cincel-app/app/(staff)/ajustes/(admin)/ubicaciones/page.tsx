import { UbicacionesClient } from "@/components/ajustes/UbicacionesClient";
import { requireCapabilityUser } from "@/lib/auth/session";
import { loadAjustesUbicaciones } from "@/lib/loaders/ajustes-ubicaciones";
import { Hydrate } from "@/lib/query/hydrate";
import { ajustesUbicacionesOptions } from "@/lib/query/options/ajustes";
import { getQueryClient, prefetch } from "@/lib/query/server";

export const dynamic = "force-dynamic";

/**
 * Ajustes › Ubicaciones (#1193): company sites, obras from Proyectos, rules,
 * defaults per person and puesto, and privacy. Administrador only (checked by
 * the segment layout and again in the loader). Prefetches
 * `qk.ajustes.page('ubicaciones')`, so the client makes no call on mount.
 */
export default async function AjustesUbicacionesPage() {
  const user = await requireCapabilityUser();
  const qc = getQueryClient();
  await prefetch(qc, ajustesUbicacionesOptions(), () => loadAjustesUbicaciones(user));

  return (
    <Hydrate qc={qc}>
      <UbicacionesClient />
    </Hydrate>
  );
}
