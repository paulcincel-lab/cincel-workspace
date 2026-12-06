import { notFound } from "next/navigation";

import { ClienteFichaPage } from "@/components/clientes/ClienteFichaPage";
import { resolveClientsCapabilities } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { CLIENTES_V2_ENABLED } from "@/lib/clientes-v2/flags";
import { parseFichaTab } from "@/lib/clientes-v2/ficha-format";
import { loadClienteHistorial } from "@/lib/loaders/cliente-historial";
import { loadClienteFicha, loadClienteNotas } from "@/lib/loaders/clientes-v2";
import { Hydrate } from "@/lib/query/hydrate";
import { qk } from "@/lib/query/keys";
import { clienteFichaOptions, clienteNotasOptions } from "@/lib/query/options/clientes-v2";
import { contactHistoryOptions } from "@/lib/query/options/contacts";
import { getQueryClient, prefetch } from "@/lib/query/server";
import { ClienteIdInputSchema } from "@/lib/validation/clientes-v2";

/**
 * `/clientes/[id]` (Clientes v2, slide 15): the client page, `?tab=resumen|proyectos|documentos|contactos|notas`
 * (default resumen). Prefetches the ficha (`qk.clientes.ficha(id)`) and, for the Notas tab, the
 * notes and the Bitácora, so the client makes no call after hydration. Behind
 * `CLIENTES_V2_ENABLED`: off, the route does not exist. An unknown client is a 404.
 */
export default async function ClienteFichaRoute({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!CLIENTES_V2_ENABLED) notFound();
  const { id } = await params;
  const parsedId = ClienteIdInputSchema.safeParse({ id });
  if (!parsedId.success) notFound();

  const user = await requireCapabilityUser();
  if (!resolveClientsCapabilities(user).canViewClients) notFound();

  const tab = parseFichaTab(((await searchParams) ?? {}).tab);
  const qc = getQueryClient();
  await Promise.all([
    prefetch(qc, clienteFichaOptions(id), () => loadClienteFicha(user, { id })),
    tab === "notas" ? prefetch(qc, clienteNotasOptions(id), () => loadClienteNotas(user, { id })) : null,
    tab === "notas" ? prefetch(qc, contactHistoryOptions(id), () => loadClienteHistorial(user, { id })) : null,
  ]);

  if (!qc.getQueryData(qk.clientes.ficha(id))) notFound();

  return (
    <Hydrate qc={qc}>
      <ClienteFichaPage clientId={id} tab={tab} />
    </Hydrate>
  );
}
