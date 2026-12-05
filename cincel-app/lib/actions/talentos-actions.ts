"use server";

import type { z } from "zod";

import { notImplementedResult } from "@/lib/stubs";
import type { ActionResult } from "@/lib/types/schedule";
import type { Benefit, PerformanceReview, PersonaSkill } from "@/lib/types/talentos-v2";
import type {
  AddPersonaSkillInputSchema,
  BenefitDraftSchema,
  PerformanceReviewDraftSchema,
  PerformanceReviewIdInputSchema,
  RemovePersonaSkillInputSchema,
  ReorderPersonaSkillsInputSchema,
  SetPersonaBenefitsInputSchema,
  UpdateBenefitInputSchema,
  UpdatePerformanceReviewInputSchema,
  UpdatePersonaLaboralInputSchema,
} from "@/lib/validation/talentos-v2";

/**
 * Talentos v2 writes (#1278, plan D15 to D17). Stubs: every write answers
 * `{ ok: false, error: "NOT_IMPLEMENTED" }` until its issue implements it. The
 * real actions parse their input with the schemas of
 * `lib/validation/talentos-v2.ts`, re-check `canManagePeople` (or the person,
 * or the leader, as each issue says), log a history event and refresh
 * `qk.personas.*`.
 */

/** Información laboral: the tipo de contrato (#1281). */
export async function updatePersonaLaboralAction(
  input: z.input<typeof UpdatePersonaLaboralInputSchema>,
): Promise<ActionResult<{ staffId: string }>> {
  return notImplementedResult(input);
}

/** Adds a habilidad; the person and `canManagePeople` (#1283, D17). */
export async function addPersonaSkillAction(input: z.input<typeof AddPersonaSkillInputSchema>): Promise<ActionResult<PersonaSkill>> {
  return notImplementedResult(input);
}

export async function removePersonaSkillAction(input: z.input<typeof RemovePersonaSkillInputSchema>): Promise<ActionResult<{ skillId: string }>> {
  return notImplementedResult(input);
}

export async function reorderPersonaSkillsAction(
  input: z.input<typeof ReorderPersonaSkillsInputSchema>,
): Promise<ActionResult<{ staffId: string }>> {
  return notImplementedResult(input);
}

/** A prestación of the catalog in Ajustes › Prestaciones (#1286, D15). */
export async function createBenefitAction(input: z.input<typeof BenefitDraftSchema>): Promise<ActionResult<Benefit>> {
  return notImplementedResult(input);
}

/** Edits, archives (`active: false`) or reorders a prestación (#1286). */
export async function updateBenefitAction(input: z.input<typeof UpdateBenefitInputSchema>): Promise<ActionResult<Benefit>> {
  return notImplementedResult(input);
}

/** Replaces the prestaciones of a person (#1286). */
export async function setPersonaBenefitsAction(input: z.input<typeof SetPersonaBenefitsInputSchema>): Promise<ActionResult<{ staffId: string }>> {
  return notImplementedResult(input);
}

/** Creates an evaluación; `canManagePeople` or the person's leader (#1287, D16). */
export async function createPerformanceReviewAction(
  input: z.input<typeof PerformanceReviewDraftSchema>,
): Promise<ActionResult<PerformanceReview>> {
  return notImplementedResult(input);
}

export async function updatePerformanceReviewAction(
  input: z.input<typeof UpdatePerformanceReviewInputSchema>,
): Promise<ActionResult<PerformanceReview>> {
  return notImplementedResult(input);
}

/** Soft delete (#1287). */
export async function deletePerformanceReviewAction(
  input: z.input<typeof PerformanceReviewIdInputSchema>,
): Promise<ActionResult<{ id: string }>> {
  return notImplementedResult(input);
}
