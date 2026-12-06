"use server";

import type { z } from "zod";

import { toActionResult } from "@/lib/actions/action-result";
import { canManagePeople } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { addStaffSkill, removeStaffSkill, reorderStaffSkills } from "@/lib/repositories/staff-skills-repository";
import { notImplementedResult } from "@/lib/stubs";
import { parseInput } from "@/lib/validation/project-flow";
import type { ActionResult } from "@/lib/types/schedule";
import type { Benefit, PerformanceReview, PersonaSkill } from "@/lib/types/talentos-v2";
import type {
  BenefitDraftSchema,
  PerformanceReviewDraftSchema,
  PerformanceReviewIdInputSchema,
  SetPersonaBenefitsInputSchema,
  UpdateBenefitInputSchema,
  UpdatePerformanceReviewInputSchema,
  UpdatePersonaLaboralInputSchema,
} from "@/lib/validation/talentos-v2";
import {
  AddPersonaSkillInputSchema,
  RemovePersonaSkillInputSchema,
  ReorderPersonaSkillsInputSchema,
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

/** The viewer of a habilidad write: the person or `canManagePeople`, else FORBIDDEN. */
async function skillsWriter(staffId: string) {
  const user = await requireCapabilityUser();
  if (user.member.id !== staffId && !canManagePeople(user)) throw new Error("FORBIDDEN: habilidades");
  return user.member.id;
}

/** Adds a habilidad; the person and `canManagePeople` (#1283, D17). Errors: FORBIDDEN, INVALID, DUPLICATE. */
export async function addPersonaSkillAction(input: z.input<typeof AddPersonaSkillInputSchema>): Promise<ActionResult<PersonaSkill>> {
  return toActionResult(async () => {
    const parsed = parseInput(AddPersonaSkillInputSchema, input);
    const actorId = await skillsWriter(parsed.staffId);
    return addStaffSkill({ ...parsed, actorId });
  });
}

/** Removes a habilidad of the person (#1283). Errors: FORBIDDEN, NOT_FOUND. */
export async function removePersonaSkillAction(input: z.input<typeof RemovePersonaSkillInputSchema>): Promise<ActionResult<{ skillId: string }>> {
  return toActionResult(async () => {
    const parsed = parseInput(RemovePersonaSkillInputSchema, input);
    const actorId = await skillsWriter(parsed.staffId);
    return removeStaffSkill({ ...parsed, actorId });
  });
}

/** Saves the order of the habilidades (#1283). */
export async function reorderPersonaSkillsAction(
  input: z.input<typeof ReorderPersonaSkillsInputSchema>,
): Promise<ActionResult<{ staffId: string }>> {
  return toActionResult(async () => {
    const parsed = parseInput(ReorderPersonaSkillsInputSchema, input);
    await skillsWriter(parsed.staffId);
    return reorderStaffSkills(parsed);
  });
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
