import "server-only";

import { after } from "next/server";
import type { z } from "zod";

import { canManageProspects, resolveClientsCapabilities } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { syncProjectFolders } from "@/lib/google/project-folders-app";
import { FLOW_ERROR, flowError } from "@/lib/project-flow/errors";
import { convertPotencial } from "@/lib/repositories/potenciales-repository";
import { ConvertPotencialInputSchema } from "@/lib/validation/clientes-v2";
import { parseInput } from "@/lib/validation/project-flow";

/**
 * Body of `convertPotencialAction` (#1271, D2): "Convertir en cliente" links
 * the potencial to a client (created from its contact when it has none) and
 * promotes the prospect to En proceso. The viewer needs `canManageProspects`,
 * and `canCreateClient` when no existing client is chosen. Drive folders are
 * created after the response. Errors: FORBIDDEN, NOT_FOUND, INVALID, NAME_TAKEN.
 */
export async function convertPotencialImpl(
  input: z.input<typeof ConvertPotencialInputSchema>,
): Promise<{ clientId: string }> {
  const user = await requireCapabilityUser();
  if (!canManageProspects(user)) throw flowError(FLOW_ERROR.FORBIDDEN, "prospects");
  const { id, clientId } = parseInput(ConvertPotencialInputSchema, input);
  if (!clientId && !resolveClientsCapabilities(user).canCreateClient) throw flowError(FLOW_ERROR.FORBIDDEN, "cliente create");
  const result = await convertPotencial(id, clientId, user.member.id);
  after(() => syncProjectFolders(result.id));
  return { clientId: result.clientId };
}
