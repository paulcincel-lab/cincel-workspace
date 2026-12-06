// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const ID = "00000000-0000-4000-8000-000000001273";

const caps = vi.hoisted(() => ({ canCreateClient: true, canEditClient: true }));
vi.mock("@/lib/auth/session", () => ({
  requireCapabilityUser: vi.fn(async () => ({ member: { id: "actor" }, access: "Administrador" })),
}));
vi.mock("@/lib/auth/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/permissions")>()),
  resolveClientsCapabilities: () => caps,
}));
const repo = vi.hoisted(() => ({ createCliente: vi.fn(), updateCliente: vi.fn() }));
vi.mock("@/lib/repositories/clientes-repository", () => repo);
vi.mock("@/lib/repositories/client-notes-repository", () => ({
  addClientNote: vi.fn(),
  deleteClientNote: vi.fn(),
  updateClientNote: vi.fn(),
}));

import { createClienteAction, updateClienteAction } from "./clientes-actions";

beforeEach(() => {
  vi.clearAllMocks();
  caps.canCreateClient = true;
  caps.canEditClient = true;
  repo.createCliente.mockResolvedValue({ id: ID });
  repo.updateCliente.mockResolvedValue({ id: ID });
});

describe("createClienteAction", () => {
  it("creates the client with the parsed draft", async () => {
    const result = await createClienteAction({ name: " Grupo Norte ", kind: "empresa", industry: "", contacts: [{ name: "Ana", isPrimary: true }] });
    expect(result).toEqual({ ok: true, data: { id: ID } });
    const [draft, actor] = repo.createCliente.mock.calls[0];
    expect(actor).toBe("actor");
    expect(draft).toMatchObject({ name: "Grupo Norte", industry: null, contacts: [{ name: "Ana", role: null, isPrimary: true }] });
  });

  it("needs canCreateClient", async () => {
    caps.canCreateClient = false;
    const result = await createClienteAction({ name: "A", kind: "empresa" });
    expect(result).toMatchObject({ ok: false });
    expect((result as { error: string }).error).toMatch(/^FORBIDDEN/);
    expect(repo.createCliente).not.toHaveBeenCalled();
  });

  it("rejects an empty name and a bad email", async () => {
    expect(await createClienteAction({ name: "  ", kind: "empresa" })).toMatchObject({ ok: false });
    expect(await createClienteAction({ name: "A", kind: "empresa", email: "x" })).toMatchObject({ ok: false });
    expect(repo.createCliente).not.toHaveBeenCalled();
  });

  it("returns the repository's NAME_TAKEN as a result", async () => {
    repo.createCliente.mockRejectedValue(new Error("NAME_TAKEN"));
    expect(await createClienteAction({ name: "A", kind: "empresa" })).toEqual({ ok: false, error: "NAME_TAKEN" });
  });
});

describe("updateClienteAction", () => {
  it("applies only the fields that were sent", async () => {
    await updateClienteAction({ id: ID, patch: { industry: "Retail" } });
    expect(repo.updateCliente).toHaveBeenCalledWith(ID, { industry: "Retail" }, "actor");
  });

  it("passes the contact list and a cleared field", async () => {
    await updateClienteAction({ id: ID, patch: { legalName: "", contacts: [{ name: "Ana", isPrimary: true }] } });
    const [, patch] = repo.updateCliente.mock.calls[0];
    expect(patch.legalName).toBeNull();
    expect(patch.contacts).toHaveLength(1);
    expect(patch).not.toHaveProperty("email");
  });

  it("needs canEditClient", async () => {
    caps.canEditClient = false;
    const result = await updateClienteAction({ id: ID, patch: { name: "B" } });
    expect((result as { error: string }).error).toMatch(/^FORBIDDEN/);
    expect(repo.updateCliente).not.toHaveBeenCalled();
  });
});
