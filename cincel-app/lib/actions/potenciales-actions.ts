"use server";

import type { z } from "zod";

import { toActionResult } from "@/lib/actions/action-result";
import { canManageProspects } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { FLOW_ERROR, flowError } from "@/lib/project-flow/errors";
import * as potencialesRepository from "@/lib/repositories/potenciales-repository";
import type { PotencialRow } from "@/lib/types/clientes-v2";
import type { ActionResult } from "@/lib/types/schedule";
import { PotencialDraftSchema, UpdatePotencialInputSchema, ClienteIdInputSchema } from "@/lib/validation/clientes-v2";
import { parseInput } from "@/lib/validation/project-flow";

/**
 * Registro rápido writes (#1271, D2). A potencial is a Proyectos prospect, so
 * deleting and undoing a delete reuse `deleteProspectAction` and
 * `restoreProspectAction`; these two add the contact the sheet captures. Each
 * parses its input with the schemas of `lib/validation/clientes-v2.ts` and
 * re-checks `canManageProspects` (FORBIDDEN otherwise). Errors: FORBIDDEN,
 * EMPTY, NOT_FOUND, NAME_TAKEN, INVALID.
 */

async function requireProspectsUser() {
  const user = await requireCapabilityUser();
  if (!canManageProspects(user)) throw flowError(FLOW_ERROR.FORBIDDEN, "prospects");
  return user;
}

/** Registro rápido: creates the prospect project and keeps its contact. */
export async function createPotencialAction(input: z.input<typeof PotencialDraftSchema>): Promise<ActionResult<PotencialRow>> {
  return toActionResult(async () => {
    const user = await requireProspectsUser();
    const draft = parseInput(PotencialDraftSchema, input);
    return potencialesRepository.createPotencial(draft, user.member.id);
  });
}

/** Editar: name, tipo de proyecto, contact and estado of a potencial. */
export async function updatePotencialAction(input: z.input<typeof UpdatePotencialInputSchema>): Promise<ActionResult<PotencialRow>> {
  return toActionResult(async () => {
    const user = await requireProspectsUser();
    const { id, patch } = parseInput(UpdatePotencialInputSchema, input);
    return potencialesRepository.updatePotencial(id, patch, user.member.id);
  });
}

/** Archivar: the potencial leaves the list as a cancelled project and keeps its history. */
export async function archivePotencialAction(input: z.input<typeof ClienteIdInputSchema>): Promise<ActionResult<{ id: string }>> {
  return toActionResult(async () => {
    const user = await requireProspectsUser();
    const { id } = parseInput(ClienteIdInputSchema, input);
    return potencialesRepository.archivePotencial(id, user.member.id);
  });
}

/** Deshacer of Archivar. */
export async function unarchivePotencialAction(input: z.input<typeof ClienteIdInputSchema>): Promise<ActionResult<{ id: string }>> {
  return toActionResult(async () => {
    const user = await requireProspectsUser();
    const { id } = parseInput(ClienteIdInputSchema, input);
    return potencialesRepository.unarchivePotencial(id, user.member.id);
  });
}
