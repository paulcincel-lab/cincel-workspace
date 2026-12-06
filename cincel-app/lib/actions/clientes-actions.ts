"use server";

import type { z } from "zod";

import { notImplementedResult } from "@/lib/stubs";
import type { ClienteNota } from "@/lib/types/clientes-v2";
import type { ActionResult } from "@/lib/types/schedule";
import type {
  AddClienteNotaInputSchema,
  ClienteDraftSchema,
  ClienteIdInputSchema,
  ClienteNotaIdInputSchema,
  ConvertPotencialInputSchema,
  UpdateClienteInputSchema,
  UpdateClienteNotaInputSchema,
} from "@/lib/validation/clientes-v2";

/**
 * Clientes v2 writes (#1267, plan D4, D5, D9). Stubs: every write answers
 * `{ ok: false, error: "NOT_IMPLEMENTED" }` until its issue implements it. The
 * real actions parse their input with the schemas of
 * `lib/validation/clientes-v2.ts`, re-check the viewer's permissions in the
 * action, log a history event and refresh `qk.clientes.*`. Prospect writes
 * (Registro rápido) reuse `createProspectAction` and friends.
 */

/** Nuevo cliente (#1273). */
export async function createClienteAction(input: z.input<typeof ClienteDraftSchema>): Promise<ActionResult<{ id: string }>> {
  return notImplementedResult(input);
}

/** Editar cliente (#1273). */
export async function updateClienteAction(input: z.input<typeof UpdateClienteInputSchema>): Promise<ActionResult<{ id: string }>> {
  return notImplementedResult(input);
}

/** Sets `archived_at` and `archived_by` (#1272, D4). */
export async function archiveClientAction(input: z.input<typeof ClienteIdInputSchema>): Promise<ActionResult<{ id: string }>> {
  return notImplementedResult(input);
}

/** Clears `archived_at` and `archived_by`; the client comes back as it was (#1272). */
export async function restoreClientAction(input: z.input<typeof ClienteIdInputSchema>): Promise<ActionResult<{ id: string }>> {
  return notImplementedResult(input);
}

/** Convertir en cliente: promotes the prospect and creates or links the client (#1271, D2). */
export async function convertPotencialAction(
  input: z.input<typeof ConvertPotencialInputSchema>,
): Promise<ActionResult<{ clientId: string }>> {
  return notImplementedResult(input);
}

/** Adds a note to the client's log (#1276, D9). */
export async function addClienteNotaAction(input: z.input<typeof AddClienteNotaInputSchema>): Promise<ActionResult<ClienteNota>> {
  return notImplementedResult(input);
}

/** Edits the viewer's own note (#1276). */
export async function updateClienteNotaAction(
  input: z.input<typeof UpdateClienteNotaInputSchema>,
): Promise<ActionResult<ClienteNota>> {
  return notImplementedResult(input);
}

/** Soft deletes the viewer's own note; administrators any (#1276). */
export async function deleteClienteNotaAction(input: z.input<typeof ClienteNotaIdInputSchema>): Promise<ActionResult<{ id: string }>> {
  return notImplementedResult(input);
}
