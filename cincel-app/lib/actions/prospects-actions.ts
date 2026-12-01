"use server";

import type { z } from "zod";

import { notImplementedResult } from "@/lib/stubs";
import type { ProspectRow } from "@/lib/types/proyectos-v2";
import type { ActionResult } from "@/lib/types/schedule";
import type { ProspectDraftSchema, ProspectIdInputSchema, UpdateProspectInputSchema } from "@/lib/validation/proyectos-v2";

/**
 * Prospect writes (#1197, plan P2 to P4, P13). Stubs: every write answers
 * `{ ok: false, error: "NOT_IMPLEMENTED" }` until #1210 implements it. The real
 * actions parse their input with the schemas of `lib/validation/proyectos-v2.ts`
 * and re-check `canManageProspects` and the viewer's role in the action.
 */

/** Quick create of a `prospecto` project (no Drive folders, etapa or tasks). */
export async function createProspectAction(input: z.input<typeof ProspectDraftSchema>): Promise<ActionResult<ProspectRow>> {
  return notImplementedResult(input);
}

/** Inline edit of a prospect's fields. */
export async function updateProspectAction(input: z.input<typeof UpdateProspectInputSchema>): Promise<ActionResult<ProspectRow>> {
  return notImplementedResult(input);
}

/** Soft delete (`deleted_at`) with undo; no confirmation dialog. */
export async function deleteProspectAction(input: z.input<typeof ProspectIdInputSchema>): Promise<ActionResult<{ id: string }>> {
  return notImplementedResult(input);
}

/** Undo of a delete, for the 6 s "Deshacer" toast. */
export async function restoreProspectAction(input: z.input<typeof ProspectIdInputSchema>): Promise<ActionResult<{ id: string }>> {
  return notImplementedResult(input);
}

/** Promotes a prospect to En proceso: same id and history, status `activo`, `promoted_at` set. */
export async function promoteProspectAction(input: z.input<typeof ProspectIdInputSchema>): Promise<ActionResult<{ id: string }>> {
  return notImplementedResult(input);
}
