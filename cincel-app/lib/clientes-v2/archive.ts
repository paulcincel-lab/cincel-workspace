import "server-only";

import type { z } from "zod";

import { resolveClientsCapabilities } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { FLOW_ERROR, flowError } from "@/lib/project-flow/errors";
import * as archiveRepository from "@/lib/repositories/clientes-archive-repository";
import type { ClienteIdInputSchema } from "@/lib/validation/clientes-v2";
import { ClienteIdInputSchema as ClienteIdParser } from "@/lib/validation/clientes-v2";
import { parseInput } from "@/lib/validation/project-flow";

/**
 * Bodies of `archiveClientAction` and `restoreClientAction` (#1272, D4). The
 * viewer needs `canEditClient`; the repository logs the history event.
 * Errors: FORBIDDEN, INVALID, NOT_FOUND.
 */
async function requireArchiveUser() {
  const user = await requireCapabilityUser();
  if (!resolveClientsCapabilities(user).canEditClient) throw flowError(FLOW_ERROR.FORBIDDEN, "cliente archive");
  return user;
}

export async function archiveClientImpl(input: z.input<typeof ClienteIdInputSchema>): Promise<{ id: string }> {
  const user = await requireArchiveUser();
  const { id } = parseInput(ClienteIdParser, input);
  return archiveRepository.archiveClient(id, user.member.id);
}

export async function restoreClientImpl(input: z.input<typeof ClienteIdInputSchema>): Promise<{ id: string }> {
  const user = await requireArchiveUser();
  const { id } = parseInput(ClienteIdParser, input);
  return archiveRepository.restoreClient(id, user.member.id);
}
