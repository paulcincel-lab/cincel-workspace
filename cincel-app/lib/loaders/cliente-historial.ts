import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { resolveClientsCapabilities } from "@/lib/auth/permissions";
import * as contactsRepository from "@/lib/repositories/contacts-repository";
import type { HistoryEvent } from "@/lib/types/core";

/**
 * `qk.contacts.history(id)` for the Cambios block of the client page's Notas
 * tab (#1275): the client's Bitácora, the same read as
 * `fetchContactHistoryAction`. Nothing without the clients capability.
 */
export async function loadClienteHistorial(user: AuthenticatedUser, input: { id: string }): Promise<HistoryEvent[]> {
  if (!resolveClientsCapabilities(user).canViewClients) return [];
  return contactsRepository.listContactHistory(input.id);
}
