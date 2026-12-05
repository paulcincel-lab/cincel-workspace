"use server";

import type { z } from "zod";

import { requireCapabilityUser } from "@/lib/auth/session";
import {
  loadBeneficiosCatalog,
  loadPersonaAnalisis,
  loadPersonaBienestar,
  loadPersonaExperiencia,
  loadPersonaPerfil,
  loadPersonaReviews,
  loadPersonaSkills,
  loadPersonasOverview,
} from "@/lib/loaders/talentos-v2";
import type {
  BeneficiosCatalogData,
  PersonaAnalisis,
  PersonaBienestarData,
  PersonaExperienciaData,
  PersonaPerfil,
  PersonaReviewsData,
  PersonaSkillsData,
  PersonasOverview,
} from "@/lib/types/talentos-v2";
import { PersonaIdInputSchema, PersonasOverviewFiltersSchema } from "@/lib/validation/talentos-v2";
import { parseInput } from "@/lib/validation/project-flow";

/**
 * Talentos v2 page-data reads (#1278). Each one parses its input, requires a
 * staff session (a guest gets FORBIDDEN) and hands the viewer to its loader in
 * `lib/loaders/talentos-v2.ts`, which enforces the privacy rules. Read-only:
 * no revalidation, no writes. While the loaders are stubs they return empty data.
 */

/** `qk.personas.overview(f)`. */
export async function getPersonasOverviewPage(input: z.input<typeof PersonasOverviewFiltersSchema>): Promise<PersonasOverview> {
  const parsed = parseInput(PersonasOverviewFiltersSchema, input);
  return loadPersonasOverview(await requireCapabilityUser(), parsed);
}

/** `qk.personas.perfil(id)`. */
export async function getPersonaPerfilData(input: z.input<typeof PersonaIdInputSchema>): Promise<PersonaPerfil | null> {
  const parsed = parseInput(PersonaIdInputSchema, input);
  return loadPersonaPerfil(await requireCapabilityUser(), parsed);
}

/** `qk.personas.skills(id)`. */
export async function getPersonaSkillsData(input: z.input<typeof PersonaIdInputSchema>): Promise<PersonaSkillsData> {
  const parsed = parseInput(PersonaIdInputSchema, input);
  return loadPersonaSkills(await requireCapabilityUser(), parsed);
}

/** `qk.personas.experiencia(id)`. */
export async function getPersonaExperienciaData(input: z.input<typeof PersonaIdInputSchema>): Promise<PersonaExperienciaData> {
  const parsed = parseInput(PersonaIdInputSchema, input);
  return loadPersonaExperiencia(await requireCapabilityUser(), parsed);
}

/** `qk.personas.analisis(id)`. */
export async function getPersonaAnalisisData(input: z.input<typeof PersonaIdInputSchema>): Promise<PersonaAnalisis | null> {
  const parsed = parseInput(PersonaIdInputSchema, input);
  return loadPersonaAnalisis(await requireCapabilityUser(), parsed);
}

/** `qk.personas.bienestar(id)`. */
export async function getPersonaBienestarData(input: z.input<typeof PersonaIdInputSchema>): Promise<PersonaBienestarData> {
  const parsed = parseInput(PersonaIdInputSchema, input);
  return loadPersonaBienestar(await requireCapabilityUser(), parsed);
}

/** `qk.personas.beneficios()`. */
export async function getBeneficiosCatalogData(): Promise<BeneficiosCatalogData> {
  return loadBeneficiosCatalog(await requireCapabilityUser());
}

/** `qk.personas.reviews(id)`. */
export async function getPersonaReviewsData(input: z.input<typeof PersonaIdInputSchema>): Promise<PersonaReviewsData> {
  const parsed = parseInput(PersonaIdInputSchema, input);
  return loadPersonaReviews(await requireCapabilityUser(), parsed);
}
