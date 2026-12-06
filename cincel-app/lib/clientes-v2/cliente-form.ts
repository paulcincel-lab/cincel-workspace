/**
 * Nuevo cliente / Editar cliente (#1273): the form state, its checks and the
 * draft it sends. Pure and client-safe. The form keeps text as typed; the
 * action trims and empties it again, so the checks here only decide what the
 * person must fix before sending.
 */
import {
  CLIENTE_CONTACTOS_MAX,
  type ClienteContactoDraft,
  type ClienteDraft,
  type ClienteFicha,
  type ClienteKind,
} from "@/lib/types/clientes-v2";

export const CLIENTE_NAME_MAX = 160;

/** One contact person row; `key` identifies the row in the list (not sent). */
export type ClienteFormContact = {
  key: string;
  /** The saved person's id; absent for a row added in this form. */
  id?: string;
  name: string;
  role: string;
  email: string;
  phone: string;
  isPrimary: boolean;
};

export type ClienteFormState = {
  name: string;
  kind: ClienteKind;
  legalName: string;
  industry: string;
  email: string;
  phone: string;
  website: string;
  location: string;
  acquisitionChannel: string;
  contacts: ClienteFormContact[];
};

export const EMPTY_CLIENTE_FORM: ClienteFormState = {
  name: "",
  kind: "empresa",
  legalName: "",
  industry: "",
  email: "",
  phone: "",
  website: "",
  location: "",
  acquisitionChannel: "",
  contacts: [],
};

export type ClienteFormErrors = {
  name?: string;
  email?: string;
  /** Errors by contact row key. */
  contacts: Record<string, { name?: string; email?: string }>;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let rowCounter = 0;
/** A fresh key for a contact row. */
export function newContactKey(): string {
  rowCounter += 1;
  return `new-${rowCounter}`;
}

export function emptyContactRow(isPrimary = false): ClienteFormContact {
  return { key: newContactKey(), name: "", role: "", email: "", phone: "", isPrimary };
}

/** The form of an existing client, from the client page data. */
export function formFromFicha(ficha: ClienteFicha): ClienteFormState {
  return {
    name: ficha.name,
    kind: ficha.kind,
    legalName: ficha.info.legalName ?? "",
    industry: ficha.info.industry ?? "",
    email: ficha.email ?? "",
    phone: ficha.phone ?? "",
    website: ficha.info.website ?? "",
    location: ficha.info.address ?? "",
    acquisitionChannel: ficha.info.acquisitionChannel ?? "",
    contacts: ficha.contacts.map((c) => ({
      key: c.id,
      id: c.id,
      name: c.name,
      role: c.role ?? "",
      email: c.email ?? "",
      phone: c.phone ?? "",
      isPrimary: c.isPrimary,
    })),
  };
}

/** The form from a partial draft (the caller already knows some values). */
export function formFromDraft(initial: Partial<ClienteDraft> | undefined): ClienteFormState {
  if (!initial) return { ...EMPTY_CLIENTE_FORM, contacts: [] };
  return {
    name: initial.name ?? "",
    kind: initial.kind ?? "empresa",
    legalName: initial.legalName ?? "",
    industry: initial.industry ?? "",
    email: initial.email ?? "",
    phone: initial.phone ?? "",
    website: initial.website ?? "",
    location: initial.location ?? "",
    acquisitionChannel: initial.acquisitionChannel ?? "",
    contacts: (initial.contacts ?? []).map((c) => ({
      key: c.id ?? newContactKey(),
      id: c.id,
      name: c.name,
      role: c.role ?? "",
      email: c.email ?? "",
      phone: c.phone ?? "",
      isPrimary: c.isPrimary,
    })),
  };
}

/**
 * What must be fixed. A contact row that is completely empty is ignored (it is
 * dropped when sending); one with data needs a name.
 */
export function validateClienteForm(state: ClienteFormState): ClienteFormErrors {
  const errors: ClienteFormErrors = { contacts: {} };
  const name = state.name.trim();
  if (!name) errors.name = "Escribe el nombre del cliente.";
  else if (name.length > CLIENTE_NAME_MAX) errors.name = `Usa ${CLIENTE_NAME_MAX} caracteres o menos.`;
  const email = state.email.trim();
  if (email && !EMAIL.test(email)) errors.email = "Escribe un correo válido.";
  for (const row of state.contacts) {
    if (isBlankContact(row)) continue;
    const rowErrors: { name?: string; email?: string } = {};
    if (!row.name.trim()) rowErrors.name = "Escribe el nombre del contacto.";
    const rowEmail = row.email.trim();
    if (rowEmail && !EMAIL.test(rowEmail)) rowErrors.email = "Escribe un correo válido.";
    if (rowErrors.name || rowErrors.email) errors.contacts[row.key] = rowErrors;
  }
  return errors;
}

export function hasClienteFormErrors(errors: ClienteFormErrors): boolean {
  return Boolean(errors.name || errors.email || Object.keys(errors.contacts).length > 0);
}

function isBlankContact(row: ClienteFormContact): boolean {
  return !row.name.trim() && !row.role.trim() && !row.email.trim() && !row.phone.trim();
}

const orNull = (value: string): string | null => {
  const text = value.trim();
  return text ? text : null;
};

/**
 * The draft to send. Blank contact rows are dropped; exactly one remaining
 * contact is primary (the first flagged one, else the first).
 */
export function toClienteDraft(state: ClienteFormState): ClienteDraft {
  const rows = state.contacts.filter((row) => !isBlankContact(row)).slice(0, CLIENTE_CONTACTOS_MAX);
  const primaryIndex = Math.max(
    0,
    rows.findIndex((row) => row.isPrimary),
  );
  const contacts: ClienteContactoDraft[] = rows.map((row, index) => ({
    ...(row.id ? { id: row.id } : {}),
    name: row.name.trim(),
    role: orNull(row.role),
    email: orNull(row.email),
    phone: orNull(row.phone),
    isPrimary: index === primaryIndex,
  }));
  return {
    name: state.name.trim(),
    kind: state.kind,
    legalName: orNull(state.legalName),
    industry: orNull(state.industry),
    email: orNull(state.email),
    phone: orNull(state.phone),
    website: orNull(state.website),
    location: orNull(state.location),
    acquisitionChannel: orNull(state.acquisitionChannel),
    contacts,
  };
}

/** Makes one row the primary contact and clears the others. */
export function setPrimaryContact(contacts: ClienteFormContact[], key: string): ClienteFormContact[] {
  return contacts.map((row) => ({ ...row, isPrimary: row.key === key }));
}

/** Removes a row; when it was the primary one, the first remaining row becomes primary. */
export function removeContact(contacts: ClienteFormContact[], key: string): ClienteFormContact[] {
  const next = contacts.filter((row) => row.key !== key);
  if (next.length > 0 && !next.some((row) => row.isPrimary)) next[0] = { ...next[0], isPrimary: true };
  return next;
}

/** Where a saved client's page lives. */
export function clientePagePath(id: string): string {
  return `/clientes/${id}`;
}
