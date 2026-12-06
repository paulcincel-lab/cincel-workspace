import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import {
  getArchivadosPage,
  getClienteArchivePreview,
  getClienteFichaData,
  getClienteNotasData,
  getClientesPage,
  getPotencialesPage,
} from "@/lib/actions/page-data/clientes-v2-actions";
import { STALE, qk } from "@/lib/query/keys";
import type {
  ArchivadosFilters,
  ArchivadosPageData,
  ClienteArchivePreview,
  ClienteFicha,
  ClienteNotasData,
  ClientesFilters,
  ClientesPageData,
  PotencialesFilters,
  PotencialesPageData,
} from "@/lib/types/clientes-v2";

/**
 * `queryOptions` for the Clientes v2 screens (#1267), 30 s stale. The server
 * pages prefetch the same keys with the loaders in `lib/loaders/clientes-v2.ts`.
 * The query functions only read.
 */

/** Clientes activos: counts, KPIs, filter options and rows. */
export function clientesListOptions(f: ClientesFilters) {
  return queryOptions<ClientesPageData>({
    queryKey: qk.clientes.list(f),
    queryFn: () => getClientesPage(f),
    staleTime: STALE.screen,
    placeholderData: keepPreviousData,
  });
}

/** Potenciales; empty without `canManageProspects`. */
export function clientesPotencialesOptions(f: PotencialesFilters) {
  return queryOptions<PotencialesPageData>({
    queryKey: qk.clientes.potenciales(f),
    queryFn: () => getPotencialesPage(f),
    staleTime: STALE.screen,
    placeholderData: keepPreviousData,
  });
}

export function clientesArchivadosOptions(f: ArchivadosFilters) {
  return queryOptions<ArchivadosPageData>({
    queryKey: qk.clientes.archivados(f),
    queryFn: () => getArchivadosPage(f),
    staleTime: STALE.screen,
    placeholderData: keepPreviousData,
  });
}

/** Projects en curso of a client, read when the archive confirmation opens. */
export function clienteArchivePreviewOptions(id: string) {
  return queryOptions<ClienteArchivePreview>({
    queryKey: qk.clientes.archivePreview(id),
    queryFn: () => getClienteArchivePreview({ id }),
    staleTime: 0,
  });
}

/** The client page; null when the client does not exist. */
export function clienteFichaOptions(id: string) {
  return queryOptions<ClienteFicha | null>({
    queryKey: qk.clientes.ficha(id),
    queryFn: () => getClienteFichaData({ id }),
    staleTime: STALE.screen,
  });
}

/** Every note of a client (the Notas tab). */
export function clienteNotasOptions(id: string) {
  return queryOptions<ClienteNotasData>({
    queryKey: qk.clientes.notas(id),
    queryFn: () => getClienteNotasData({ id }),
    staleTime: STALE.screen,
  });
}

/** Prefix of every Clientes query, for invalidation after a write. */
export const CLIENTES_PREFIX = qk.clientes.all;
