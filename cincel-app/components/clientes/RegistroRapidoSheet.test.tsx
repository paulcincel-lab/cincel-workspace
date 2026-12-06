// @vitest-environment happy-dom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestQueryClient } from "@/lib/query/test-utils";
import { resetClientesUi, useClientesUi } from "@/lib/stores/clientes-ui";
import type { PotencialRow } from "@/lib/types/clientes-v2";

const actions = vi.hoisted(() => ({
  createPotencialAction: vi.fn(),
  updatePotencialAction: vi.fn(),
  archivePotencialAction: vi.fn(),
  unarchivePotencialAction: vi.fn(),
}));
vi.mock("@/lib/actions/potenciales-actions", () => actions);
vi.mock("@/lib/actions/prospects-actions", () => ({ deleteProspectAction: vi.fn(), restoreProspectAction: vi.fn() }));
vi.mock("@/lib/actions/clientes-actions", () => ({ convertPotencialAction: vi.fn() }));
const toastFn = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastFn }));

import { RegistroRapidoSheet } from "./RegistroRapidoSheet";

const ROW: PotencialRow = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Casa Lomas",
  projectKind: "residencial",
  contactName: null,
  contactPhone: null,
  contactEmail: null,
  estado: "en_revision",
  createdAt: "2026-12-01T00:00:00.000Z",
  lastActivityAt: null,
};

function setup(props: Parameters<typeof RegistroRapidoSheet>[0] = {}) {
  const client = createTestQueryClient();
  return render(
    <QueryClientProvider client={client}>
      <RegistroRapidoSheet {...props} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  resetClientesUi();
  actions.createPotencialAction.mockResolvedValue({ ok: true, data: ROW });
  actions.updatePotencialAction.mockResolvedValue({ ok: true, data: ROW });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("RegistroRapidoSheet", () => {
  it("renders nothing while closed", () => {
    setup();
    expect(screen.queryByText("Registro rápido")).toBeNull();
  });

  it("shows the error of each required field and does not save", async () => {
    useClientesUi.getState().openQuickAdd();
    useClientesUi.getState().patchQuickAddDraft({ name: "" });
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Escribe el nombre del proyecto.")).toBeTruthy();
    expect(actions.createPotencialAction).not.toHaveBeenCalled();
  });

  it("validates the phone and the email", async () => {
    useClientesUi.getState().openQuickAdd();
    useClientesUi.getState().patchQuickAddDraft({ name: "Casa Lomas", phone: "123", email: "x" });
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Escribe el teléfono a 10 dígitos.")).toBeTruthy();
    expect(screen.getByText("Escribe un correo válido.")).toBeTruthy();
    expect(actions.createPotencialAction).not.toHaveBeenCalled();
  });

  it("saves, clears the draft and closes", async () => {
    useClientesUi.getState().openQuickAdd();
    setup();
    fireEvent.change(screen.getByLabelText(/Nombre del proyecto/), { target: { value: "Casa Lomas" } });
    fireEvent.change(screen.getByLabelText("Contacto"), { target: { value: "Ana Pérez" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(actions.createPotencialAction).toHaveBeenCalledTimes(1));
    expect(actions.createPotencialAction.mock.calls[0][0]).toMatchObject({
      name: "Casa Lomas",
      projectKind: "residencial",
      contactName: "Ana Pérez",
      phone: null,
      email: null,
      estado: "en_revision",
    });
    await waitFor(() => expect(useClientesUi.getState().quickAddOpen).toBe(false));
    expect(useClientesUi.getState().quickAddDraft.name).toBe("");
  });

  it("with Guardar y crear otro it stays open with an empty form", async () => {
    useClientesUi.getState().openQuickAdd();
    useClientesUi.getState().setCreateAnother(true);
    useClientesUi.getState().patchQuickAddDraft({ name: "Casa Lomas" });
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(actions.createPotencialAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(useClientesUi.getState().quickAddDraft.name).toBe(""));
    expect(useClientesUi.getState().quickAddOpen).toBe(true);
  });

  it("edits a row: prefilled, saves through the update action and hides Guardar y crear otro", async () => {
    const onOpenChange = vi.fn();
    setup({
      open: true,
      editingId: ROW.id,
      initial: { name: ROW.name, projectKind: "residencial", estado: "en_revision" },
      onOpenChange,
    });
    expect((screen.getByLabelText(/Nombre del proyecto/) as HTMLInputElement).value).toBe("Casa Lomas");
    expect(screen.queryByText("Guardar y crear otro")).toBeNull();
    fireEvent.change(screen.getByLabelText(/Nombre del proyecto/), { target: { value: "Casa Lomas II" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(actions.updatePotencialAction).toHaveBeenCalledTimes(1));
    expect(actions.updatePotencialAction.mock.calls[0][0]).toMatchObject({ id: ROW.id, patch: { name: "Casa Lomas II" } });
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("shows a server error inline and stays open", async () => {
    actions.createPotencialAction.mockResolvedValue({ ok: false, error: "NAME_TAKEN" });
    useClientesUi.getState().openQuickAdd();
    useClientesUi.getState().patchQuickAddDraft({ name: "Casa Lomas" });
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(useClientesUi.getState().quickAddOpen).toBe(true);
  });
});
