"use client";

import { setContactPeopleAction } from "@/lib/actions/contacts-actions";
import { useActionMutation } from "@/lib/query/mutation";
import { qk } from "@/lib/query/keys";
import { CATALOG_CONTACTS_PREFIX, PERSONAS_CONTACTS_PREFIX } from "@/lib/query/options/personas";
import type { ContactPersonInput } from "@/lib/types/core";

/**
 * Saves the whole `contact_people` list of a client (the Contactos tab, the
 * "Agregar contacto" sheet, make primary and delete) and refreshes the client
 * page, the old Clientes list, the contact sheet and its Bitácora. `inline`
 * leaves the error to the form that shows it instead of a toast.
 */
export function useSaveContactos(clientId: string, options: { inline?: boolean; successToast?: string } = {}) {
  return useActionMutation((people: ContactPersonInput[]) => setContactPeopleAction(clientId, people), {
    invalidate: [
      qk.clientes.ficha(clientId),
      PERSONAS_CONTACTS_PREFIX,
      CATALOG_CONTACTS_PREFIX,
      qk.contacts.detail(clientId),
      qk.contacts.history(clientId),
    ],
    successToast: options.successToast ?? "Contactos guardados",
    ...(options.inline ? { onFormError: () => undefined } : {}),
  });
}
