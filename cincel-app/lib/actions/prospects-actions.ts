"use server";

import { after } from "next/server";
import type { z } from "zod";

import { toActionResult } from "@/lib/actions/action-result";
import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { canManageProspects, resolveActivitiesCapabilities } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { syncProjectFolders } from "@/lib/google/project-folders-app";
import { FLOW_ERROR, flowError } from "@/lib/project-flow/errors";
import * as prospectsRepository from "@/lib/repositories/prospects-repository";
import type { ProspectRow } from "@/lib/types/proyectos-v2";
import type { ActionResult } from "@/lib/types/schedule";
import {
  ProspectDraftSchema,
  ProspectIdInputSchema,
  PromoteProspectInputSchema,
  UpdateProspectInputSchema,
} from "@/lib/validation/proyectos-v2";
import { parseInput } from "@/lib/validation/project-flow";

/**
 * Prospect writes (#1210, plan P2 to P4, P13). Each action parses its input
 * with the schemas of `lib/validation/proyectos-v2.ts` and re-checks
 * `canManageProspects` (FORBIDDEN otherwise). A prospect is a `projects` row
 * with status `prospecto`: quick create makes no Drive folders, etapa or tasks;
 * delete is soft with an undo; promotion keeps the id and the history. Every
 * change a person makes is a `history_events` row. Errors: FORBIDDEN, EMPTY,
 * NOT_FOUND, NAME_TAKEN, INVALID, PHASE_MISMATCH, NO_PHASES.
 */

async function requireProspectsUser(): Promise<AuthenticatedUser> {
  const user = await requireCapabilityUser();
  if (!canManageProspects(user)) throw flowError(FLOW_ERROR.FORBIDDEN, "prospects");
  return user;
}

/** Quick create of a `prospecto` project (no Drive folders, etapa or tasks). Responsable = the creator. */
export async function createProspectAction(input: z.input<typeof ProspectDraftSchema>): Promise<ActionResult<ProspectRow>> {
  return toActionResult(async () => {
    const user = await requireProspectsUser();
    const draft = parseInput(ProspectDraftSchema, input);
    return prospectsRepository.createProspect(draft, user.member.id);
  });
}

/** Inline edit of a prospect's fields. */
export async function updateProspectAction(input: z.input<typeof UpdateProspectInputSchema>): Promise<ActionResult<ProspectRow>> {
  return toActionResult(async () => {
    const user = await requireProspectsUser();
    const { id, patch } = parseInput(UpdateProspectInputSchema, input);
    return prospectsRepository.updateProspect(id, patch, user.member.id);
  });
}

/** Soft delete (`deleted_at`) with undo; no confirmation dialog. */
export async function deleteProspectAction(input: z.input<typeof ProspectIdInputSchema>): Promise<ActionResult<{ id: string }>> {
  return toActionResult(async () => {
    const user = await requireProspectsUser();
    const { id } = parseInput(ProspectIdInputSchema, input);
    return prospectsRepository.softDeleteProspect(id, user.member.id);
  });
}

/** Undo of a delete, for the 6 s "Deshacer" toast. */
export async function restoreProspectAction(input: z.input<typeof ProspectIdInputSchema>): Promise<ActionResult<{ id: string }>> {
  return toActionResult(async () => {
    const user = await requireProspectsUser();
    const { id } = parseInput(ProspectIdInputSchema, input);
    return prospectsRepository.restoreProspect(id, user.member.id);
  });
}

/**
 * Promotes a prospect to En proceso: same id and history, status `activo`,
 * `promoted_at` set, the starting etapa started. Choosing the etapa (sending
 * `startWorkflowId` or `phaseIds`) also needs `activities.canCreateActivity`,
 * as project create does. Drive folders are created after the response; a
 * failure leaves the project active with `drive_folder_status = failed`.
 */
export async function promoteProspectAction(input: z.input<typeof PromoteProspectInputSchema>): Promise<ActionResult<{ id: string }>> {
  return toActionResult(async () => {
    const user = await requireProspectsUser();
    const { id, flowId, startWorkflowId, phaseIds } = parseInput(PromoteProspectInputSchema, input);
    const picksEtapa = startWorkflowId !== undefined || phaseIds !== undefined;
    if (picksEtapa && !resolveActivitiesCapabilities(user).canCreateActivity) {
      throw flowError(FLOW_ERROR.FORBIDDEN, "start etapa");
    }
    const result = await prospectsRepository.promoteProspect(id, { flowId, startWorkflowId, phaseIds }, user.member.id);
    after(() => syncProjectFolders(result.id));
    return result;
  });
}
