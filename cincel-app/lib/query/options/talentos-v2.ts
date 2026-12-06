import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import {
  getBeneficiosCatalogData,
  getPersonaAnalisisData,
  getPersonaBienestarData,
  getPersonaExperienciaData,
  getPersonaPerfilData,
  getPersonaReviewsData,
  getPersonaSkillsData,
  getPersonasOverviewPage,
} from "@/lib/actions/page-data/talentos-v2-actions";
import { STALE, qk } from "@/lib/query/keys";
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
 * `queryOptions` for the Talentos v2 screens (#1278), 30 s stale. The server
 * pages prefetch the same keys with the loaders in `lib/loaders/talentos-v2.ts`.
 * The query functions only read.
 */

export function personasOverviewOptions(f: PersonasOverviewFilters) {
  return queryOptions<PersonasOverview>({
    queryKey: qk.personas.overview(f),
    queryFn: () => getPersonasOverviewPage(f),
    staleTime: STALE.screen,
    placeholderData: keepPreviousData,
  });
}

/** The worker profile; null when the person does not exist. */
export function personaPerfilOptions(id: string) {
  return queryOptions<PersonaPerfil | null>({
    queryKey: qk.personas.perfil(id),
    queryFn: () => getPersonaPerfilData({ id }),
    staleTime: STALE.screen,
  });
}

export function personaSkillsOptions(id: string) {
  return queryOptions<PersonaSkillsData>({
    queryKey: qk.personas.skills(id),
    queryFn: () => getPersonaSkillsData({ id }),
    staleTime: STALE.screen,
  });
}

export function personaExperienciaOptions(id: string) {
  return queryOptions<PersonaExperienciaData>({
    queryKey: qk.personas.experiencia(id),
    queryFn: () => getPersonaExperienciaData({ id }),
    staleTime: STALE.screen,
  });
}

/** Análisis de Chavita; null for a viewer without access or without data. */
export function personaAnalisisOptions(id: string) {
  return queryOptions<PersonaAnalisis | null>({
    queryKey: qk.personas.analisis(id),
    queryFn: () => getPersonaAnalisisData({ id }),
    staleTime: STALE.screen,
  });
}

export function personaBienestarOptions(id: string) {
  return queryOptions<PersonaBienestarData>({
    queryKey: qk.personas.bienestar(id),
    queryFn: () => getPersonaBienestarData({ id }),
    staleTime: STALE.screen,
  });
}

/** The prestaciones catalog of Ajustes › Prestaciones. */
export function beneficiosCatalogOptions() {
  return queryOptions<BeneficiosCatalogData>({
    queryKey: qk.personas.beneficios(),
    queryFn: () => getBeneficiosCatalogData(),
    staleTime: STALE.screen,
  });
}

export function personaReviewsOptions(id: string) {
  return queryOptions<PersonaReviewsData>({
    queryKey: qk.personas.reviews(id),
    queryFn: () => getPersonaReviewsData({ id }),
    staleTime: STALE.screen,
  });
}
