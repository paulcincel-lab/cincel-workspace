import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import {
  type ArchivadosFilters,
  type ArchivadosPageData,
  type ClienteFicha,
  type ClienteNotasData,
  type ClientesFilters,
  type ClientesPageData,
  type PotencialesFilters,
  type PotencialesPageData,
} from "@/lib/types/clientes-v2";

/**
 * Clientes v2 loaders (#1267): `(user, input) => data`, called by the
 * page-data actions in `lib/actions/page-data/clientes-v2-actions.ts` and by a
 * server prefetch under the same keys. Stubs: reads return safe empty defaults
 * and never throw; #1269 (list), #1271 (potenciales), #1272 (archivados),
 * #1274 (ficha) and #1276 (notas) own the bodies. The real ones re-check the
 * viewer's capability (`canManageProspects` for Potenciales).
 */

const EMPTY_COUNTS = { activos: 0, potenciales: 0, archivados: 0 };

/** `qk.clientes.list(f)`: counts, KPIs, filter options and the rows of Clientes activos (#1269, at most 3 statements). */
export async function loadClientes(user: AuthenticatedUser, filters: ClientesFilters): Promise<ClientesPageData> {
  void user;
  void filters;
  return {
    counts: EMPTY_COUNTS,
    kpis: { total: 0, activos: 0, potenciales: 0, enPropuesta: 0 },
    rows: [],
    giros: [],
    nextCursor: null,
  };
}

/** `qk.clientes.potenciales(f)`: the rows and KPIs of Potenciales; nothing without `canManageProspects` (#1271). */
export async function loadPotenciales(user: AuthenticatedUser, filters: PotencialesFilters): Promise<PotencialesPageData> {
  void user;
  void filters;
  return { kpis: { total: 0, enCotizacion: 0, seguimiento: 0, sinActividad: 0 }, rows: [] };
}

/** `qk.clientes.archivados(f)`: the archived clients (#1272). */
export async function loadArchivados(user: AuthenticatedUser, filters: ArchivadosFilters): Promise<ArchivadosPageData> {
  void user;
  void filters;
  return { rows: [], giros: [] };
}

/** `qk.clientes.ficha(id)`: the client page (#1274, at most 5 statements plus the cached Drive listing); null when it does not exist. */
export async function loadClienteFicha(user: AuthenticatedUser, input: { id: string }): Promise<ClienteFicha | null> {
  void user;
  void input;
  return null;
}

/** `qk.clientes.notas(id)`: every note of a client, newest first (#1276). */
export async function loadClienteNotas(user: AuthenticatedUser, input: { id: string }): Promise<ClienteNotasData> {
  void user;
  void input;
  return { notes: [] };
}
