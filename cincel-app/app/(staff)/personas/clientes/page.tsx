import { redirect } from "next/navigation";

import { PersonasContactsScreen } from "@/components/personas/PersonasContacts";
import { preparePersonasContactsPage } from "@/lib/personas/contacts-page.server";
import { CLIENTES_V2_ENABLED } from "@/lib/clientes-v2/flags";
import { personasClientesRedirect } from "@/lib/clientes-v2/url";
import { Hydrate } from "@/lib/query/hydrate";

/** `/personas/clientes` (redesign FE §3.6): Clientes from the Directorio contacts; `?contacto=<id>` opens the contact sheet. */
export default async function PersonasClientesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  // Clientes v2 (D1): Clientes lives at `/clientes`; `?contacto=<id>` opens `/clientes/<id>`.
  if (CLIENTES_V2_ENABLED) redirect(personasClientesRedirect(params));
  const { qc, tab, tipo } = await preparePersonasContactsPage("clientes", params);
  return (
    <Hydrate qc={qc}>
      <PersonasContactsScreen tab={tab} tipo={tipo} />
    </Hydrate>
  );
}
