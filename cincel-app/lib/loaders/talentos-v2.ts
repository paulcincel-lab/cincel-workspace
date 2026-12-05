import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import type {
  BeneficiosCatalogData,
  PersonaAnalisis,
  PersonaBienestarData,
  PersonaExperienciaData,
  PersonaPerfil,
  PersonaReviewsData,
  PersonaSkillsData,
  PersonasOverview,
  PersonasOverviewFilters,
} from "@/lib/types/talentos-v2";

/**
 * Talentos v2 loaders (#1278): `(user, input) => data`, called by the
 * page-data actions in `lib/actions/page-data/talentos-v2-actions.ts` and by a
 * server prefetch under the same keys. Stubs: reads return safe empty defaults
 * and never throw; #1279 (overview), #1281 (perfil), #1283 (habilidades),
 * #1284 (experiencia), #1285 (análisis), #1286 (bienestar) and #1287
 * (evaluaciones) own the bodies. The real ones enforce D13 (personal data only
 * for `canManagePeople` and the person), D14 (the análisis for `canManagePeople`,
 * the leader and the person) and D16 (a person sees their own evaluaciones).
 */

/** `qk.personas.overview(f)`: KPIs by área, Activos and Vacaciones, and the cards (#1279, at most 3 statements). */
export async function loadPersonasOverview(user: AuthenticatedUser, filters: PersonasOverviewFilters): Promise<PersonasOverview> {
  void user;
  void filters;
  return { total: 0, areas: [], activos: 0, enVacaciones: 0, cards: [] };
}

/** `qk.personas.perfil(id)`: datos generales, información laboral, vacaciones and próxima ausencia (#1281); null when the person does not exist. */
export async function loadPersonaPerfil(user: AuthenticatedUser, input: { id: string }): Promise<PersonaPerfil | null> {
  void user;
  void input;
  return null;
}

/** `qk.personas.skills(id)`: the person's habilidades and the team's suggestions (#1283). */
export async function loadPersonaSkills(user: AuthenticatedUser, input: { id: string }): Promise<PersonaSkillsData> {
  void user;
  void input;
  return { skills: [], suggestions: [] };
}

/** `qk.personas.experiencia(id)`: the projects the person was on, newest first (#1284). */
export async function loadPersonaExperiencia(user: AuthenticatedUser, input: { id: string }): Promise<PersonaExperienciaData> {
  void user;
  void input;
  return { items: [], total: 0 };
}

/** `qk.personas.analisis(id)`: Análisis de Chavita; null for a viewer without access or without data (#1285). */
export async function loadPersonaAnalisis(user: AuthenticatedUser, input: { id: string }): Promise<PersonaAnalisis | null> {
  void user;
  void input;
  return null;
}

/** `qk.personas.bienestar(id)`: the person's prestaciones and the catalog (#1286). */
export async function loadPersonaBienestar(user: AuthenticatedUser, input: { id: string }): Promise<PersonaBienestarData> {
  void user;
  void input;
  return { assigned: [], catalog: [] };
}

/** `qk.personas.beneficios()`: the catalog of Ajustes › Prestaciones (#1286). */
export async function loadBeneficiosCatalog(user: AuthenticatedUser): Promise<BeneficiosCatalogData> {
  void user;
  return { benefits: [] };
}

/** `qk.personas.reviews(id)`: the person's evaluaciones, newest first; empty without access (#1287). */
export async function loadPersonaReviews(user: AuthenticatedUser, input: { id: string }): Promise<PersonaReviewsData> {
  void user;
  void input;
  return { reviews: [], canWrite: false };
}
