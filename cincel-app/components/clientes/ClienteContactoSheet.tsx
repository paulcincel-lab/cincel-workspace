"use client";

import { useState } from "react";

import { useSaveContactos } from "@/components/clientes/use-cliente-contactos";
import { FormSheet } from "@/components/patterns/FormSheet";
import { Checkbox } from "@/components/ui/shadcn/checkbox";
import { FormField } from "@/components/ui/shadcn/form-field";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import {
  EMPTY_CONTACTO_DRAFT,
  contactoDraftError,
  contactoToDraft,
  contactosAfterSave,
  type ContactoDraft,
} from "@/lib/clientes-v2/ficha-format";
import { useClientesUi } from "@/lib/stores/clientes-ui";
import type { ClienteContactoPrincipal } from "@/lib/types/clientes-v2";

/**
 * The drawer to add or edit one contact of the client ("+ Agregar contacto",
 * "Editar" in the Contactos tab): nombre, puesto, correo, teléfono and
 * principal. Driven by the Clientes UI store (`contactoSheet`).
 */
export type ClienteContactoSheetProps = {
  clientId: string;
  contacts: ClienteContactoPrincipal[];
};

function ContactoForm({ clientId, contacts, target }: ClienteContactoSheetProps & { target: string }) {
  const editing = target === "nuevo" ? null : (contacts.find((c) => c.id === target) ?? null);
  const [draft, setDraft] = useState<ContactoDraft>(() => (editing ? contactoToDraft(editing) : EMPTY_CONTACTO_DRAFT));
  const [error, setError] = useState<string | null>(null);
  const save = useSaveContactos(clientId, { inline: true });
  const close = () => useClientesUi.getState().closeContactoSheet();
  const patch = (next: Partial<ContactoDraft>) => setDraft((d) => ({ ...d, ...next }));

  async function onSubmit() {
    const problem = contactoDraftError(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    await save.mutateAsync(contactosAfterSave(contacts, editing?.id ?? null, draft));
    close();
  }

  return (
    <FormSheet
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={editing ? "Editar contacto" : "Agregar contacto"}
      description="Personas del cliente con quien se trata el proyecto."
      submitLabel="Guardar contacto"
      onSubmit={onSubmit}
      pending={save.isPending}
      error={error}
    >
      <div className="flex flex-col gap-4">
        <FormField>
          <Label className="mb-2 block">Nombre</Label>
          <Input value={draft.name} onChange={(e) => patch({ name: e.target.value })} autoComplete="off" />
        </FormField>
        <FormField>
          <Label className="mb-2 block">Puesto</Label>
          <Input value={draft.role} onChange={(e) => patch({ role: e.target.value })} autoComplete="off" />
        </FormField>
        <FormField>
          <Label className="mb-2 block">Correo</Label>
          <Input type="email" value={draft.email} onChange={(e) => patch({ email: e.target.value })} autoComplete="off" />
        </FormField>
        <FormField>
          <Label className="mb-2 block">Teléfono</Label>
          <Input type="tel" value={draft.phone} onChange={(e) => patch({ phone: e.target.value })} autoComplete="off" />
        </FormField>
        <FormField className="flex items-center gap-2">
          <Checkbox checked={draft.isPrimary} onCheckedChange={(checked) => patch({ isPrimary: checked === true })} />
          <Label>Contacto principal</Label>
        </FormField>
      </div>
    </FormSheet>
  );
}

export function ClienteContactoSheet({ clientId, contacts }: ClienteContactoSheetProps) {
  const target = useClientesUi((s) => s.contactoSheet);
  if (target === null) return null;
  return <ContactoForm key={target} clientId={clientId} contacts={contacts} target={target} />;
}
