import { notFound, redirect } from "next/navigation";

import { ArchivadosView } from "@/components/clientes/ArchivadosView";
import { ClientesView } from "@/components/clientes/ClientesView";
import { PotencialesView } from "@/components/clientes/PotencialesView";
import { canManageProspects, resolveClientsCapabilities } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { CLIENTES_V2_ENABLED } from "@/lib/clientes-v2/flags";
import {
  CLIENTES_HREF,
  parseArchivadosFilters,
  parseClientesFilters,
  parseClientesSeccion,
  parsePotencialesFilters,
} from "@/lib/clientes-v2/url";
import { loadArchivados, loadClientes, loadPotenciales } from "@/lib/loaders/clientes-v2";
import { Hydrate } from "@/lib/query/hydrate";
import {
  clientesArchivadosOptions,
  clientesListOptions,
  clientesPotencialesOptions,
} from "@/lib/query/options/clientes-v2";
import { getQueryClient, prefetch } from "@/lib/query/server";

/**
 * `/clientes` (Clientes v2, D1): Clientes activos, Potenciales and Archivados in one page,
 * `?seccion=activos|potenciales|archivados` (default activos). The counts live in the
 * list read, so the active section's read is prefetched here and hydrated; the section
 * tabs of the other two warm on hover. Potenciales is for who can manage prospects (anyone
 * else gets Activos). Behind `CLIENTES_V2_ENABLED`: off, the route does not exist.
 */
export default async function ClientesPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
} = {}) {
  if (!CLIENTES_V2_ENABLED) notFound();
  const params = (await searchParams) ?? {};
  const user = await requireCapabilityUser();
  if (!resolveClientsCapabilities(user).canViewClients) notFound();

  const seccion = parseClientesSeccion(params.seccion);
  if (seccion === "potenciales" && !canManageProspects(user)) redirect(CLIENTES_HREF);

  const qc = getQueryClient();
  if (seccion === "potenciales") {
    const filters = parsePotencialesFilters(params);
    await prefetch(qc, clientesPotencialesOptions(filters), () => loadPotenciales(user, filters));
    return (
      <Hydrate qc={qc}>
        <PotencialesView filters={filters} />
      </Hydrate>
    );
  }
  if (seccion === "archivados") {
    const filters = parseArchivadosFilters(params);
    await prefetch(qc, clientesArchivadosOptions(filters), () => loadArchivados(user, filters));
    return (
      <Hydrate qc={qc}>
        <ArchivadosView filters={filters} />
      </Hydrate>
    );
  }
  const filters = parseClientesFilters(params);
  await prefetch(qc, clientesListOptions(filters), () => loadClientes(user, filters));
  return (
    <Hydrate qc={qc}>
      <ClientesView filters={filters} />
    </Hydrate>
  );
}
