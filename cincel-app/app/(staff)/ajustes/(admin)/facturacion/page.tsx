import { notFound, redirect } from "next/navigation";

import { FacturacionClient } from "@/components/ajustes/FacturacionClient";
import { canViewBilling } from "@/lib/auth/permissions";
import { getSessionAccess, requireCapabilityUser } from "@/lib/auth/session";
import { loadAjustesFacturacion } from "@/lib/loaders/ajustes-facturacion";
import { Hydrate } from "@/lib/query/hydrate";
import { ajustesFacturacionOptions } from "@/lib/query/options/ajustes";
import { getQueryClient, prefetch } from "@/lib/query/server";
import { FACTURACION_SECTIONS } from "@/lib/shell/settings-sections/facturacion";
import { visibleSettingsSections } from "@/lib/shell/settings-sections/visible";

export const dynamic = "force-dynamic";

/**
 * Ajustes › Facturación (#1188): what the workspace costs, from the external
 * billing service. The segment layout 404s anyone without `canViewBilling`;
 * the page checks it again, prefetches `qk.ajustes.page("facturacion")` with
 * the loader and renders the visible sections of
 * `lib/shell/settings-sections/facturacion`.
 */
export default async function AjustesFacturacionPage() {
  const access = await getSessionAccess();
  if (!access.user) redirect("/login");
  const user = await requireCapabilityUser();
  if (!canViewBilling(user)) notFound();

  const sections = visibleSettingsSections(FACTURACION_SECTIONS, user);
  const qc = getQueryClient();
  await prefetch(qc, ajustesFacturacionOptions(), () => loadAjustesFacturacion(user));

  return (
    <Hydrate qc={qc}>
      <FacturacionClient>
        {sections.map(({ name, Component }) => (
          <Component key={name} />
        ))}
      </FacturacionClient>
    </Hydrate>
  );
}
