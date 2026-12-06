"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2, Plus, Trash2, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { FormDialog } from "@/components/patterns/FormDialog";
import { OptionCard } from "@/components/patterns/OptionCard";
import { errorProps, FieldError } from "@/components/proyectos/NuevoProyectoFields";
import { Button } from "@/components/ui/shadcn/button";
import { Checkbox } from "@/components/ui/shadcn/checkbox";
import { FormField } from "@/components/ui/shadcn/form-field";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { RadioGroup } from "@/components/ui/shadcn/radio-group";
import { createClienteAction, updateClienteAction } from "@/lib/actions/clientes-actions";
import {
  CLIENTE_NAME_MAX,
  clientePagePath,
  emptyContactRow,
  formFromDraft,
  formFromFicha,
  hasClienteFormErrors,
  removeContact,
  setPrimaryContact,
  toClienteDraft,
  validateClienteForm,
  type ClienteFormContact,
  type ClienteFormErrors,
  type ClienteFormState,
} from "@/lib/clientes-v2/cliente-form";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { clienteFichaOptions } from "@/lib/query/options/clientes-v2";
import { useClientesUi } from "@/lib/stores/clientes-ui";
import {
  CLIENTE_CONTACTOS_MAX,
  CLIENTE_KIND_LABEL,
  type ClienteDraft,
  type ClienteKind,
} from "@/lib/types/clientes-v2";

/**
 * Nuevo cliente and Editar cliente (#1273, plan D5): one dialog for both.
 * It opens from the store (`clienteForm`: "nuevo" or a client id; the caller
 * passes the matching `clientId`, null for a new one) and holds the client's
 * fields, razón social, giro (free text, suggestions from `giros`) and the
 * contact people. Creating lands on the new client's page; editing refreshes
 * the list and the page through the `qk.clientes.*` invalidation, no reload.
 * Editing without `initial` reads the client page data (same cache key as the
 * page).
 */
export type ClienteFormDialogProps = {
  /** The client being edited; null for a new one. */
  clientId: string | null;
  initial?: Partial<ClienteDraft>;
  /** Existing giro values, as suggestions. */
  giros: string[];
};

const KIND_ICON = { empresa: Building2, particular: User } as const;
const KINDS: readonly ClienteKind[] = ["empresa", "particular"];

export function ClienteFormDialog({ clientId, initial, giros }: ClienteFormDialogProps) {
  const target = useClientesUi((s) => s.clienteForm);
  const close = useClientesUi((s) => s.closeClienteForm);
  if (target === null) return null;
  return <ClienteFormBody clientId={clientId} initial={initial} giros={giros} onClose={close} />;
}

function ClienteFormBody({
  clientId,
  initial,
  giros,
  onClose,
}: ClienteFormDialogProps & { onClose: () => void }) {
  const needsFetch = clientId !== null && initial === undefined;
  const ficha = useQuery({ ...clienteFichaOptions(clientId ?? ""), enabled: needsFetch });
  const title = clientId ? "Editar cliente" : "Nuevo cliente";
  const submitLabel = clientId ? "Guardar cambios" : "Crear cliente";

  if (needsFetch && !ficha.data) {
    return (
      <FormDialog
        open
        onOpenChange={(open) => !open && onClose()}
        onSubmit={async () => undefined}
        title={title}
        submitLabel={submitLabel}
        pending
        error={ficha.isError || ficha.data === null ? "No pudimos cargar el cliente." : null}
        size="lg"
      >
        <p role="status" className="py-6 text-sm text-muted-foreground">
          {ficha.isError || ficha.data === null ? "No pudimos cargar el cliente." : "Cargando cliente…"}
        </p>
      </FormDialog>
    );
  }
  const start = needsFetch && ficha.data ? formFromFicha(ficha.data) : formFromDraft(initial);
  return <ClienteForm clientId={clientId} start={start} giros={giros} onClose={onClose} title={title} submitLabel={submitLabel} />;
}

function ClienteForm({
  clientId,
  start,
  giros,
  onClose,
  title,
  submitLabel,
}: {
  clientId: string | null;
  start: ClienteFormState;
  giros: string[];
  onClose: () => void;
  title: string;
  submitLabel: string;
}) {
  const router = useRouter();
  const uid = useId();
  const [state, setState] = useState<ClienteFormState>(start);
  const [errors, setErrors] = useState<ClienteFormErrors>({ contacts: {} });
  const [serverError, setServerError] = useState<string | null>(null);

  const invalidate = () => [qk.clientes.all, qk.personas.counts(), ...(clientId ? [qk.contacts.detail(clientId)] : [])];
  const create = useActionMutation(createClienteAction, {
    invalidate,
    errorContext: { entity: "cliente" },
    onFormError: setServerError,
    successToast: "Cliente creado.",
  });
  const update = useActionMutation(updateClienteAction, {
    invalidate,
    errorContext: { entity: "cliente" },
    onFormError: setServerError,
    successToast: "Cambios guardados.",
  });
  const pending = create.isPending || update.isPending;

  const patch = (next: Partial<ClienteFormState>) => setState((s) => ({ ...s, ...next }));
  const patchContact = (key: string, next: Partial<ClienteFormContact>) =>
    setState((s) => ({ ...s, contacts: s.contacts.map((row) => (row.key === key ? { ...row, ...next } : row)) }));

  const submit = async () => {
    const found = validateClienteForm(state);
    setErrors(found);
    if (hasClienteFormErrors(found)) {
      setServerError("Revisa los campos marcados.");
      return;
    }
    setServerError(null);
    const draft = toClienteDraft(state);
    try {
      if (clientId) {
        await update.mutateAsync({ id: clientId, patch: draft });
        onClose();
      } else {
        const created = await create.mutateAsync(draft);
        onClose();
        router.push(clientePagePath(created.id));
      }
    } catch {
      // The mutation already put the error copy in `serverError`.
    }
  };

  const id = (name: string) => `${uid}-${name}`;
  const listId = id("giros");

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      onSubmit={submit}
      title={title}
      description="Los campos con asterisco son obligatorios."
      submitLabel={submitLabel}
      pending={pending}
      error={serverError}
      size="lg"
    >
      <div className="grid gap-4 py-2 sm:grid-cols-2">
        <FormField id={id("name")} className="sm:col-span-2">
          <Label className="block text-sm font-normal text-muted-foreground">
            Nombre<span aria-hidden="true"> *</span>
          </Label>
          <Input
            value={state.name}
            maxLength={CLIENTE_NAME_MAX}
            onChange={(e) => patch({ name: e.target.value })}
            className="mt-1"
            autoFocus
            {...errorProps(id("name"), errors.name)}
          />
          <FieldError id={id("name")} message={errors.name} />
        </FormField>

        <fieldset className="sm:col-span-2">
          <legend className="text-sm font-normal text-muted-foreground">Tipo de cliente</legend>
          <RadioGroup
            aria-label="Tipo de cliente"
            value={state.kind}
            onValueChange={(v) => patch({ kind: v as ClienteKind })}
            className="mt-1 grid-cols-2"
          >
            {KINDS.map((k) => (
              <OptionCard key={k} value={k} label={CLIENTE_KIND_LABEL[k]} icon={KIND_ICON[k]} />
            ))}
          </RadioGroup>
        </fieldset>

        <FormField>
          <Label className="block text-sm font-normal text-muted-foreground">Razón social</Label>
          <Input value={state.legalName} maxLength={200} onChange={(e) => patch({ legalName: e.target.value })} className="mt-1" />
        </FormField>

        <FormField>
          <Label className="block text-sm font-normal text-muted-foreground">Giro</Label>
          <Input
            value={state.industry}
            maxLength={120}
            list={listId}
            autoComplete="off"
            onChange={(e) => patch({ industry: e.target.value })}
            className="mt-1"
          />
          <datalist id={listId}>
            {giros.map((giro) => (
              <option key={giro} value={giro} />
            ))}
          </datalist>
        </FormField>

        <FormField id={id("email")}>
          <Label className="block text-sm font-normal text-muted-foreground">Correo</Label>
          <Input
            type="email"
            value={state.email}
            maxLength={200}
            onChange={(e) => patch({ email: e.target.value })}
            className="mt-1"
            {...errorProps(id("email"), errors.email)}
          />
          <FieldError id={id("email")} message={errors.email} />
        </FormField>

        <FormField>
          <Label className="block text-sm font-normal text-muted-foreground">Teléfono</Label>
          <Input type="tel" value={state.phone} maxLength={40} onChange={(e) => patch({ phone: e.target.value })} className="mt-1" />
        </FormField>

        <FormField>
          <Label className="block text-sm font-normal text-muted-foreground">Sitio web</Label>
          <Input type="url" value={state.website} maxLength={300} onChange={(e) => patch({ website: e.target.value })} className="mt-1" />
        </FormField>

        <FormField>
          <Label className="block text-sm font-normal text-muted-foreground">Cómo llegaron a nosotros</Label>
          <Input
            value={state.acquisitionChannel}
            maxLength={120}
            onChange={(e) => patch({ acquisitionChannel: e.target.value })}
            className="mt-1"
          />
        </FormField>

        <FormField className="sm:col-span-2">
          <Label className="block text-sm font-normal text-muted-foreground">Dirección</Label>
          <Input value={state.location} maxLength={300} onChange={(e) => patch({ location: e.target.value })} className="mt-1" />
        </FormField>

        <fieldset className="sm:col-span-2">
          <legend className="text-sm font-medium">Contactos</legend>
          {state.contacts.length === 0 ? (
            <p className="mt-1 text-sm text-muted-foreground">Aún no hay contactos. Agrega a quien atiende por el cliente.</p>
          ) : null}
          <ul className="mt-2 grid gap-3">
            {state.contacts.map((row, index) => (
              <ContactRow
                key={row.key}
                row={row}
                index={index + 1}
                errors={errors.contacts[row.key]}
                onChange={(next) => patchContact(row.key, next)}
                onPrimary={() => patch({ contacts: setPrimaryContact(state.contacts, row.key) })}
                onRemove={() => patch({ contacts: removeContact(state.contacts, row.key) })}
              />
            ))}
          </ul>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            disabled={state.contacts.length >= CLIENTE_CONTACTOS_MAX}
            onClick={() => patch({ contacts: [...state.contacts, emptyContactRow(state.contacts.length === 0)] })}
          >
            <Plus aria-hidden="true" />
            Agregar contacto
          </Button>
        </fieldset>
      </div>
    </FormDialog>
  );
}

function ContactRow({
  row,
  index,
  errors,
  onChange,
  onPrimary,
  onRemove,
}: {
  row: ClienteFormContact;
  index: number;
  errors: { name?: string; email?: string } | undefined;
  onChange: (next: Partial<ClienteFormContact>) => void;
  onPrimary: () => void;
  onRemove: () => void;
}) {
  const uid = useId();
  const nameId = `${uid}-name`;
  const emailId = `${uid}-email`;
  return (
    <li className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2">
      <div>
        <Input
          aria-label={`Nombre del contacto ${index}`}
          placeholder="Nombre"
          value={row.name}
          maxLength={160}
          onChange={(e) => onChange({ name: e.target.value })}
          id={nameId}
          {...errorProps(nameId, errors?.name)}
        />
        <FieldError id={nameId} message={errors?.name} />
      </div>
      <Input
        aria-label={`Puesto del contacto ${index}`}
        placeholder="Puesto"
        value={row.role}
        maxLength={120}
        onChange={(e) => onChange({ role: e.target.value })}
      />
      <div>
        <Input
          type="email"
          aria-label={`Correo del contacto ${index}`}
          placeholder="Correo"
          value={row.email}
          maxLength={200}
          onChange={(e) => onChange({ email: e.target.value })}
          id={emailId}
          {...errorProps(emailId, errors?.email)}
        />
        <FieldError id={emailId} message={errors?.email} />
      </div>
      <Input
        type="tel"
        aria-label={`Teléfono del contacto ${index}`}
        placeholder="Teléfono"
        value={row.phone}
        maxLength={40}
        onChange={(e) => onChange({ phone: e.target.value })}
      />
      <div className="flex items-center justify-between gap-2 sm:col-span-2">
        <Label className="flex items-center gap-2 text-sm font-normal">
          <Checkbox checked={row.isPrimary} onCheckedChange={(checked) => checked && onPrimary()} aria-label={`Contacto ${index} principal`} />
          Contacto principal
        </Label>
        <Button type="button" variant="ghost" size="sm" onClick={onRemove} aria-label={`Quitar contacto ${index}`}>
          <Trash2 aria-hidden="true" />
          Quitar
        </Button>
      </div>
    </li>
  );
}
