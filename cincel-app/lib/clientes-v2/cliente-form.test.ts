// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { ClienteFicha } from "@/lib/types/clientes-v2";
import { ClienteDraftSchema, UpdateClienteInputSchema } from "@/lib/validation/clientes-v2";

import {
  EMPTY_CLIENTE_FORM,
  clientePagePath,
  emptyContactRow,
  formFromDraft,
  formFromFicha,
  hasClienteFormErrors,
  removeContact,
  setPrimaryContact,
  toClienteDraft,
  validateClienteForm,
} from "./cliente-form";

const ID = "00000000-0000-4000-8000-000000001273";

function row(over: Partial<ReturnType<typeof emptyContactRow>> = {}) {
  return { ...emptyContactRow(), ...over };
}

describe("validateClienteForm", () => {
  it("needs a name", () => {
    const errors = validateClienteForm(EMPTY_CLIENTE_FORM);
    expect(errors.name).toBe("Escribe el nombre del cliente.");
    expect(hasClienteFormErrors(errors)).toBe(true);
  });

  it("accepts a name alone", () => {
    expect(hasClienteFormErrors(validateClienteForm({ ...EMPTY_CLIENTE_FORM, name: "Familia Ruiz" }))).toBe(false);
  });

  it("checks the client email", () => {
    const errors = validateClienteForm({ ...EMPTY_CLIENTE_FORM, name: "A", email: "no-es-correo" });
    expect(errors.email).toBe("Escribe un correo válido.");
  });

  it("ignores blank contact rows and asks a name from the ones with data", () => {
    const blank = row();
    const incomplete = row({ role: "Compras" });
    const badMail = row({ name: "Ana", email: "ana@" });
    const errors = validateClienteForm({ ...EMPTY_CLIENTE_FORM, name: "A", contacts: [blank, incomplete, badMail] });
    expect(errors.contacts[blank.key]).toBeUndefined();
    expect(errors.contacts[incomplete.key]).toEqual({ name: "Escribe el nombre del contacto." });
    expect(errors.contacts[badMail.key]).toEqual({ email: "Escribe un correo válido." });
  });
});

describe("toClienteDraft", () => {
  it("trims, empties text and drops blank contact rows", () => {
    const draft = toClienteDraft({
      ...EMPTY_CLIENTE_FORM,
      name: "  Grupo Norte ",
      legalName: " Grupo Norte SA de CV ",
      industry: "   ",
      contacts: [row(), row({ name: " Ana ", role: " Compras ", email: "ANA@norte.mx" })],
    });
    expect(draft.name).toBe("Grupo Norte");
    expect(draft.legalName).toBe("Grupo Norte SA de CV");
    expect(draft.industry).toBeNull();
    expect(draft.contacts).toEqual([{ name: "Ana", role: "Compras", email: "ANA@norte.mx", phone: null, isPrimary: true }]);
  });

  it("keeps exactly one primary contact and the saved ids", () => {
    const draft = toClienteDraft({
      ...EMPTY_CLIENTE_FORM,
      name: "A",
      contacts: [row({ name: "Uno", id: ID }), row({ name: "Dos", isPrimary: true }), row({ name: "Tres", isPrimary: true })],
    });
    expect(draft.contacts?.map((c) => c.isPrimary)).toEqual([false, true, false]);
    expect(draft.contacts?.[0].id).toBe(ID);
    expect(draft.contacts?.[1]).not.toHaveProperty("id");
  });

  it("produces a draft the action schema accepts", () => {
    const draft = toClienteDraft({ ...EMPTY_CLIENTE_FORM, name: "Casa", contacts: [row({ name: "Ana", email: "ana@x.mx" })] });
    expect(ClienteDraftSchema.safeParse(draft).success).toBe(true);
    expect(UpdateClienteInputSchema.safeParse({ id: ID, patch: draft }).success).toBe(true);
  });
});

describe("contact rows", () => {
  it("makes one row primary", () => {
    const a = row({ isPrimary: true });
    const b = row();
    expect(setPrimaryContact([a, b], b.key).map((r) => r.isPrimary)).toEqual([false, true]);
  });

  it("hands the primary flag to the first row left when the primary one is removed", () => {
    const a = row({ isPrimary: true });
    const b = row();
    const c = row();
    expect(removeContact([a, b, c], a.key).map((r) => r.isPrimary)).toEqual([true, false]);
    expect(removeContact([a], a.key)).toEqual([]);
  });
});

describe("initial values", () => {
  it("builds the form from the client page data", () => {
    const form = formFromFicha({
      id: ID,
      name: "Grupo Norte",
      kind: "empresa",
      email: "hola@norte.mx",
      phone: null,
      info: { legalName: "Grupo Norte SA", industry: "Retail", address: null, website: null, acquisitionChannel: "Referido" },
      contacts: [{ id: ID, name: "Ana", role: "Compras", phone: null, email: null, isPrimary: true }],
    } as unknown as ClienteFicha);
    expect(form).toMatchObject({ name: "Grupo Norte", legalName: "Grupo Norte SA", industry: "Retail", phone: "", acquisitionChannel: "Referido" });
    expect(form.contacts[0]).toMatchObject({ id: ID, key: ID, role: "Compras", isPrimary: true });
  });

  it("builds the form from a partial draft", () => {
    expect(formFromDraft(undefined)).toEqual(EMPTY_CLIENTE_FORM);
    expect(formFromDraft({ name: "Casa", kind: "particular" })).toMatchObject({ name: "Casa", kind: "particular", legalName: "" });
  });
});

it("links to the client page", () => {
  expect(clientePagePath(ID)).toBe(`/clientes/${ID}`);
});

describe("draft schema", () => {
  it("rejects a bad email and empties blank text", () => {
    expect(ClienteDraftSchema.safeParse({ name: "A", kind: "empresa", email: "x" }).success).toBe(false);
    const parsed = ClienteDraftSchema.parse({ name: "A", kind: "empresa", email: "", legalName: " " });
    expect(parsed.email).toBeNull();
    expect(parsed.legalName).toBeNull();
  });
});
