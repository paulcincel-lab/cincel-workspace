"use server";

import type { z } from "zod";

import { toActionResult } from "@/lib/actions/action-result";
import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { canSeeAdminData, resolveClientsCapabilities } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import {
  addClientNote,
  deleteClientNote,
  updateClientNote,
} from "@/lib/repositories/client-notes-repository";
import * as clientesRepository from "@/lib/repositories/clientes-repository";
import type { ClienteDraft, ClienteNota } from "@/lib/types/clientes-v2";
import { archiveClientImpl, restoreClientImpl } from "@/lib/clientes-v2/archive";
import { convertPotencialImpl } from "@/lib/clientes-v2/convert-potencial";
import type { ActionResult } from "@/lib/types/schedule";
import {
  AddClienteNotaInputSchema,
  ClienteDraftSchema,
  type ClienteIdInputSchema,
  ClienteNotaIdInputSchema,
  type ConvertPotencialInputSchema,
  UpdateClienteInputSchema,
  UpdateClienteNotaInputSchema,
} from "@/lib/validation/clientes-v2";
import { parseInput } from "@/lib/validation/project-flow";

/**
 * Clientes v2 writes (#1267, plan D4, D5, D9). Stubs: every write answers
 * `{ ok: false, error: "NOT_IMPLEMENTED" }` until its issue implements it. The
 * real actions parse their input with the schemas of
 * `lib/validation/clientes-v2.ts`, re-check the viewer's permissions in the
 * action, log a history event and refresh `qk.clientes.*`. Prospect writes
 * (Registro rápido) reuse `createProspectAction` and friends.
 */

/** The viewer of a note write: its staff id and whether it is an administrator. */
function noteViewer(user: AuthenticatedUser) {
  return { id: user.member.id, isAdmin: canSeeAdminData(user) };
}

/**
 * Nuevo cliente (#1273): creates the client and its contact people. Needs
 * `canCreateClient`. Errors: FORBIDDEN, INVALID, NAME_TAKEN.
 */
export async function createClienteAction(input: z.input<typeof ClienteDraftSchema>): Promise<ActionResult<{ id: string }>> {
  return toActionResult(async () => {
    const user = await requireCapabilityUser();
    if (!resolveClientsCapabilities(user).canCreateClient) throw new Error("FORBIDDEN: cliente create");
    const draft = parseInput(ClienteDraftSchema, input);
    return clientesRepository.createCliente(draft as ClienteDraft, user.member.id);
  });
}

/**
 * Editar cliente (#1273): updates the fields present in `patch`; `patch.contacts`
 * replaces the contact people. Needs `canEditClient`. Errors: FORBIDDEN,
 * INVALID, NOT_FOUND, NAME_TAKEN.
 */
export async function updateClienteAction(input: z.input<typeof UpdateClienteInputSchema>): Promise<ActionResult<{ id: string }>> {
  return toActionResult(async () => {
    const user = await requireCapabilityUser();
    if (!resolveClientsCapabilities(user).canEditClient) throw new Error("FORBIDDEN: cliente edit");
    const { id, patch } = parseInput(UpdateClienteInputSchema, input);
    // The partial schema fills a missing text field with null; only the keys the caller sent are applied.
    const sent = new Set(Object.keys((input as { patch?: object }).patch ?? {}));
    const kept = Object.fromEntries(Object.entries(patch).filter(([key]) => sent.has(key)));
    return clientesRepository.updateCliente(id, kept as Partial<ClienteDraft>, user.member.id);
  });
}

/** Sets `archived_at` and `archived_by` (#1272, D4). */
export async function archiveClientAction(input: z.input<typeof ClienteIdInputSchema>): Promise<ActionResult<{ id: string }>> {
  return toActionResult(() => archiveClientImpl(input));
}

/** Clears `archived_at` and `archived_by`; the client comes back as it was (#1272). */
export async function restoreClientAction(input: z.input<typeof ClienteIdInputSchema>): Promise<ActionResult<{ id: string }>> {
  return toActionResult(() => restoreClientImpl(input));
}

/** Convertir en cliente: promotes the prospect and creates or links the client (#1271, D2). */
export async function convertPotencialAction(
  input: z.input<typeof ConvertPotencialInputSchema>,
): Promise<ActionResult<{ clientId: string }>> {
  return toActionResult(() => convertPotencialImpl(input));
}

/** Adds a note to the client's log (#1276, D9). */
export async function addClienteNotaAction(input: z.input<typeof AddClienteNotaInputSchema>): Promise<ActionResult<ClienteNota>> {
  return toActionResult(async () => {
    const parsed = parseInput(AddClienteNotaInputSchema, input);
    const user = await requireCapabilityUser();
    if (!resolveClientsCapabilities(user).canEditClient) throw new Error("FORBIDDEN: client note");
    return addClientNote(parsed, noteViewer(user));
  });
}

/** Edits the viewer's own note (#1276). */
export async function updateClienteNotaAction(
  input: z.input<typeof UpdateClienteNotaInputSchema>,
): Promise<ActionResult<ClienteNota>> {
  return toActionResult(async () => {
    const parsed = parseInput(UpdateClienteNotaInputSchema, input);
    const user = await requireCapabilityUser();
    if (!resolveClientsCapabilities(user).canEditClient) throw new Error("FORBIDDEN: client note");
    return updateClientNote(parsed, noteViewer(user));
  });
}

/** Soft deletes the viewer's own note; administrators any (#1276). */
export async function deleteClienteNotaAction(input: z.input<typeof ClienteNotaIdInputSchema>): Promise<ActionResult<{ id: string }>> {
  return toActionResult(async () => {
    const parsed = parseInput(ClienteNotaIdInputSchema, input);
    const user = await requireCapabilityUser();
    if (!resolveClientsCapabilities(user).canEditClient) throw new Error("FORBIDDEN: client note");
    return deleteClientNote(parsed.id, noteViewer(user));
  });
}
