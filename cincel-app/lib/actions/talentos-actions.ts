"use server";

import type { z } from "zod";

import { toActionResult } from "@/lib/actions/action-result";
import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { canManagePeople } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { FLOW_ERROR, flowError } from "@/lib/project-flow/errors";
import * as benefitsRepository from "@/lib/repositories/benefits-repository";
import * as performanceReviewsRepository from "@/lib/repositories/performance-reviews-repository";
import { setStaffContractType } from "@/lib/repositories/staff-repository";
import { addStaffSkill, removeStaffSkill, reorderStaffSkills } from "@/lib/repositories/staff-skills-repository";
import { resolveReviewAccess } from "@/lib/talentos-v2/reviews";
import { parseInput } from "@/lib/validation/project-flow";
import type { ActionResult } from "@/lib/types/schedule";
import type { Benefit, PerformanceReview, PersonaSkill } from "@/lib/types/talentos-v2";
import {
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
  return toActionResult(async () => {
    const parsed = parseInput(UpdatePersonaLaboralInputSchema, input);
    const user = await requireCapabilityUser();
    if (!canManagePeople(user)) throw flowError(FLOW_ERROR.FORBIDDEN);
    return setStaffContractType({ ...parsed, actorId: user.member.id });
  });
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

/** The prestaciones writes need `canManagePeople`: FORBIDDEN otherwise. */
async function requirePeopleManager(): Promise<AuthenticatedUser> {
  const user = await requireCapabilityUser();
  if (!canManagePeople(user)) throw flowError("FORBIDDEN");
  return user;
}

/** A prestación of the catalog in Ajustes › Prestaciones (#1286, D15). */
export async function createBenefitAction(input: z.input<typeof BenefitDraftSchema>): Promise<ActionResult<Benefit>> {
  return toActionResult(async () => {
    await requirePeopleManager();
    return benefitsRepository.createBenefit(parseInput(BenefitDraftSchema, input));
  });
}

/** Edits, archives (`active: false`) or reorders a prestación (#1286). */
export async function updateBenefitAction(input: z.input<typeof UpdateBenefitInputSchema>): Promise<ActionResult<Benefit>> {
  return toActionResult(async () => {
    await requirePeopleManager();
    const parsed = parseInput(UpdateBenefitInputSchema, input);
    return benefitsRepository.updateBenefit(parsed.id, parsed.patch);
  });
}

/** Replaces the prestaciones of a person (#1286). */
export async function setPersonaBenefitsAction(input: z.input<typeof SetPersonaBenefitsInputSchema>): Promise<ActionResult<{ staffId: string }>> {
  return toActionResult(async () => {
    const user = await requirePeopleManager();
    const parsed = parseInput(SetPersonaBenefitsInputSchema, input);
    await benefitsRepository.setStaffBenefits(parsed.staffId, parsed.benefitIds, user.member.id);
    return { staffId: parsed.staffId };
  });
}

/** Creates an evaluación; `canManagePeople` or the person's leader (#1287, D16). */
export async function createPerformanceReviewAction(
  input: z.input<typeof PerformanceReviewDraftSchema>,
): Promise<ActionResult<PerformanceReview>> {
  return toActionResult(async () => {
    const draft = parseInput(PerformanceReviewDraftSchema, input);
    const user = await requireReviewWriter(draft.staffId);
    return performanceReviewsRepository.createReview(draft, user.member.id);
  });
}

/** Edits period, date, score or retroalimentación; same access as create. */
export async function updatePerformanceReviewAction(
  input: z.input<typeof UpdatePerformanceReviewInputSchema>,
): Promise<ActionResult<PerformanceReview>> {
  return toActionResult(async () => {
    const { id, patch } = parseInput(UpdatePerformanceReviewInputSchema, input);
    const existing = await performanceReviewsRepository.getReview(id);
    if (!existing) throw flowError(FLOW_ERROR.NOT_FOUND, "review");
    const user = await requireReviewWriter(existing.staffId);
    return performanceReviewsRepository.updateReview(id, patch, user.member.id);
  });
}

/** Soft delete (#1287). */
export async function deletePerformanceReviewAction(
  input: z.input<typeof PerformanceReviewIdInputSchema>,
): Promise<ActionResult<{ id: string }>> {
  return toActionResult(async () => {
    const { id } = parseInput(PerformanceReviewIdInputSchema, input);
    const existing = await performanceReviewsRepository.getReview(id);
    if (!existing) throw flowError(FLOW_ERROR.NOT_FOUND, "review");
    const user = await requireReviewWriter(existing.staffId);
    const { id: deletedId } = await performanceReviewsRepository.softDeleteReview(id, user.member.id);
    return { id: deletedId };
  });
}

/** `canManagePeople` or the leader of `staffId`; FORBIDDEN otherwise (D16). */
async function requireReviewWriter(staffId: string): Promise<AuthenticatedUser> {
  const user = await requireCapabilityUser();
  const isLeader = await performanceReviewsRepository.isLeaderOf(user.member.id, staffId);
  if (!resolveReviewAccess({ canManagePeople: canManagePeople(user), isLeader, isSelf: false }).canWrite) {
    throw flowError(FLOW_ERROR.FORBIDDEN, "evaluaciones");
  }
  return user;
}
