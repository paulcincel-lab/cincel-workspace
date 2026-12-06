// @vitest-environment happy-dom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestQueryClient } from "@/lib/query/test-utils";
import { resetClientesUi, useClientesUi } from "@/lib/stores/clientes-ui";

const ID = "00000000-0000-4000-8000-000000001273";
const NEW_ID = "00000000-0000-4000-8000-000000009999";

const actions = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/actions/clientes-actions", () => ({
  createClienteAction: actions.create,
  updateClienteAction: actions.update,
}));
const pageData = vi.hoisted(() => ({ ficha: vi.fn() }));
vi.mock("@/lib/actions/page-data/clientes-v2-actions", () => ({
  getClienteFichaData: pageData.ficha,
  getClientesPage: vi.fn(),
  getPotencialesPage: vi.fn(),
  getArchivadosPage: vi.fn(),
  getClienteNotasData: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

import { ClienteFormDialog } from "./ClienteFormDialog";

function renderDialog(props: Parameters<typeof ClienteFormDialog>[0]) {
  const client = createTestQueryClient();
  return render(
    <QueryClientProvider client={client}>
      <ClienteFormDialog {...props} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  resetClientesUi();
  actions.create.mockResolvedValue({ ok: true, data: { id: NEW_ID } });
  actions.update.mockResolvedValue({ ok: true, data: { id: ID } });
});
afterEach(cleanup);

describe("Nuevo cliente", () => {
  it("renders nothing while the form is closed", () => {
    renderDialog({ clientId: null, giros: [] });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("names every control", () => {
    useClientesUi.getState().openClienteForm("nuevo");
    renderDialog({ clientId: null, giros: ["Retail", "Hotelería"] });
    expect(screen.getByRole("dialog", { name: "Nuevo cliente" })).toBeTruthy();
    for (const name of ["Nombre", "Razón social", "Giro", "Correo", "Teléfono", "Sitio web", "Cómo llegaron a nosotros", "Dirección"]) {
      expect(screen.getByLabelText(new RegExp(`^${name}( \\*)?$`))).toBeTruthy();
    }
    expect(screen.getByRole("radio", { name: "Empresa" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Particular" })).toBeTruthy();
    expect(document.querySelectorAll("datalist option")).toHaveLength(2);
  });

  it("asks for a name before sending", async () => {
    useClientesUi.getState().openClienteForm("nuevo");
    renderDialog({ clientId: null, giros: [] });
    fireEvent.click(screen.getByRole("button", { name: "Crear cliente" }));
    expect(await screen.findAllByText("Escribe el nombre del cliente.")).not.toHaveLength(0);
    expect(actions.create).not.toHaveBeenCalled();
  });

  it("creates the client with its contacts and lands on its page", async () => {
    useClientesUi.getState().openClienteForm("nuevo");
    renderDialog({ clientId: null, giros: [] });
    fireEvent.change(screen.getByLabelText(/^Nombre \*$/), { target: { value: "Grupo Norte" } });
    fireEvent.change(screen.getByLabelText("Razón social"), { target: { value: "Grupo Norte SA de CV" } });
    fireEvent.change(screen.getByLabelText("Giro"), { target: { value: "Retail" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar contacto" }));
    fireEvent.change(screen.getByLabelText("Nombre del contacto 1"), { target: { value: "Ana" } });
    fireEvent.change(screen.getByLabelText("Puesto del contacto 1"), { target: { value: "Compras" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear cliente" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/clientes/${NEW_ID}`));
    expect(actions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Grupo Norte",
        kind: "empresa",
        legalName: "Grupo Norte SA de CV",
        industry: "Retail",
        contacts: [expect.objectContaining({ name: "Ana", role: "Compras", isPrimary: true })],
      }),
    );
    expect(useClientesUi.getState().clienteForm).toBeNull();
  });

  it("shows a duplicate name and stays open", async () => {
    actions.create.mockResolvedValue({ ok: false, error: "NAME_TAKEN" });
    useClientesUi.getState().openClienteForm("nuevo");
    renderDialog({ clientId: null, giros: [] });
    fireEvent.change(screen.getByLabelText(/^Nombre \*$/), { target: { value: "Grupo Norte" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear cliente" }));
    expect(await screen.findByText("Ya existe un cliente con ese nombre.")).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
    expect(useClientesUi.getState().clienteForm).toBe("nuevo");
  });

  it("has no serious axe violations", async () => {
    useClientesUi.getState().openClienteForm("nuevo");
    renderDialog({ clientId: null, giros: ["Retail"] });
    fireEvent.click(screen.getByRole("button", { name: "Agregar contacto" }));
    const results = await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } });
    const serious = results.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
    expect(serious.map((v) => v.id)).toEqual([]);
  });
});

describe("Editar cliente", () => {
  it("starts from the given values and saves the whole form", async () => {
    useClientesUi.getState().openClienteForm(ID);
    renderDialog({
      clientId: ID,
      giros: [],
      initial: { name: "Grupo Norte", kind: "empresa", legalName: "Grupo Norte SA", contacts: [{ id: ID, name: "Ana", role: null, email: null, phone: null, isPrimary: true }] },
    });
    expect(screen.getByRole("dialog", { name: "Editar cliente" })).toBeTruthy();
    expect((screen.getByLabelText("Razón social") as HTMLInputElement).value).toBe("Grupo Norte SA");
    fireEvent.change(screen.getByLabelText("Giro"), { target: { value: "Hotelería" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(actions.update).toHaveBeenCalled());
    const arg = actions.update.mock.calls[0][0];
    expect(arg.id).toBe(ID);
    expect(arg.patch).toMatchObject({ industry: "Hotelería", contacts: [expect.objectContaining({ id: ID, name: "Ana" })] });
    await waitFor(() => expect(useClientesUi.getState().clienteForm).toBeNull());
    expect(router.push).not.toHaveBeenCalled();
  });

  it("reads the client when no values are given", async () => {
    pageData.ficha.mockResolvedValue({
      id: ID,
      name: "Casa Ruiz",
      kind: "particular",
      email: "ruiz@example.test",
      phone: null,
      info: { legalName: null, industry: "Residencial", address: "Calle 1", website: null, acquisitionChannel: null },
      contacts: [],
    });
    useClientesUi.getState().openClienteForm(ID);
    renderDialog({ clientId: ID, giros: [] });
    await waitFor(() => expect((screen.getByLabelText(/^Nombre \*$/) as HTMLInputElement).value).toBe("Casa Ruiz"));
    expect((screen.getByLabelText("Dirección") as HTMLInputElement).value).toBe("Calle 1");
  });
});
