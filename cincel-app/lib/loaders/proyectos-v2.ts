import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { stubDefault } from "@/lib/stubs";
import type {
  PortfolioTrend,
  ProspectosFilters,
  ProspectosPageData,
  ProyectoFotosData,
  SectionCounts,
  TerminadosFilters,
  TerminadosPageData,
} from "@/lib/types/proyectos-v2";

/**
 * Proyectos v2 loaders (#1197): `(user, input) => data`, called by the
 * page-data actions in `lib/actions/page-data/proyectos-v2-actions.ts` and by
 * a server prefetch under the same keys. Stubs: reads return safe empty
 * defaults and never throw; Phases 3 to 5 own the bodies. The real loaders
 * re-check `canViewProjects` (and `canManageProspects` for Prospectos).
 */

/** `qk.proyectos.counts()`: the count of each section tab (#1206). */
export async function loadProyectosCounts(user: AuthenticatedUser): Promise<SectionCounts> {
  return stubDefault({ prospectos: 0, en_proceso: 0, terminados: 0 }, user);
}

/** `qk.proyectos.trend()`: the portfolio trend card, admin data (#1206). */
export async function loadPortfolioTrend(user: AuthenticatedUser): Promise<PortfolioTrend> {
  return stubDefault({ unit: "MXN" as const, total: null, changePct: null, points: [], from: null, to: null }, user);
}

/** `qk.proyectos.prospectos(f)`: the rows and KPIs of Prospectos; nothing without `canManageProspects` (#1210). */
export async function loadProspectos(user: AuthenticatedUser, filters: ProspectosFilters): Promise<ProspectosPageData> {
  return stubDefault(
    {
      rows: [],
      kpis: {
        count: 0,
        potentialValueMxn: 0,
        byStage: { en_revision: 0, propuesta_enviada: 0, seguimiento: 0 },
        followUpsDue: 0,
      },
    },
    user,
    filters,
  );
}

/** `qk.proyectos.terminados(f)`: completed projects, and cancelled ones on request (#1206). */
export async function loadTerminados(user: AuthenticatedUser, filters: TerminadosFilters): Promise<TerminadosPageData> {
  return stubDefault({ rows: [] }, user, filters);
}

/** `qk.proyectos.fotos(id)`: the Fotos de obra of a project; empty when the project is out of scope (#1212). */
export async function loadProyectoFotos(user: AuthenticatedUser, input: { id: string }): Promise<ProyectoFotosData> {
  return stubDefault({ photos: [], coverDriveFileId: null }, user, input);
}
