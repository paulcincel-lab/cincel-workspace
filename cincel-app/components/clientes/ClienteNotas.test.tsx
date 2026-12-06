// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

const actions = vi.hoisted(() => ({
  addClienteNotaAction: vi.fn(),
  updateClienteNotaAction: vi.fn(),
  deleteClienteNotaAction: vi.fn(),
}));

vi.mock("@/lib/actions/clientes-actions", () => actions);
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { qk } from "@/lib/query/keys";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import { resetClienteNotasUi } from "@/lib/stores/cliente-notas-ui";
import type { ClienteNota } from "@/lib/types/clientes-v2";

import { ClienteNotas } from "./ClienteNotas";

const CLIENT_ID = "00000000-0000-4000-8000-000000001276";

function nota(overrides: Partial<ClienteNota>): ClienteNota {
  return {
    id: "n1",
    authorId: "00000000-0000-4000-8000-0000000000a1",
    authorName: "Ana López",
    authorPhotoUrl: null,
    body: "Llamar para confirmar el presupuesto.",
    createdAt: "2026-12-12T18:00:00.000Z",
    canEdit: true,
    ...overrides,
  };
}

const own = nota({ id: "n1" });
const others = nota({ id: "n2", authorName: "Luis Ruiz", body: "Pidió una visita.", canEdit: false });
const migrated = nota({ id: "n3", authorId: null, authorName: null, body: "Nota original.", canEdit: false });

function renderNotas(props: Partial<React.ComponentProps<typeof ClienteNotas>> = {}) {
  const client = createTestQueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  renderWithQueryClient(
    <ClienteNotas clientId={CLIENT_ID} notes={[own, others, migrated]} total={3} variant="tab" {...props} />,
    { client },
  );
  return { invalidated: () => invalidate.mock.calls.map((c) => (c[0] as { queryKey: unknown }).queryKey) };
}

beforeEach(() => {
  resetClienteNotasUi();
  for (const fn of Object.values(actions)) fn.mockReset();
});
afterEach(cleanup);

describe("ClienteNotas", () => {
  it("lists notes with author, date with year and a signature for the migrated one", () => {
    renderNotas();
    expect(screen.getByText("Ana López")).toBeTruthy();
    expect(screen.getAllByText(/12 dic 2026/).length).toBe(3);
    expect(screen.getByText("Sin autor")).toBeTruthy();
    expect(screen.getByText("Pidió una visita.")).toBeTruthy();
  });

  it("offers the row menu only on notes the viewer can edit", () => {
    renderNotas();
    expect(screen.getAllByRole("button", { name: "Acciones" })).toHaveLength(1);
  });

  it("shows the empty copy", () => {
    renderNotas({ notes: [], total: 0 });
    expect(screen.getByText("Aún no hay notas de seguimiento.")).toBeTruthy();
  });

  it("the card links to every note when there are more than shown", () => {
    const onViewAll = vi.fn();
    renderNotas({ variant: "card", notes: [own], total: 5, onViewAll });
    fireEvent.click(screen.getByRole("button", { name: "Ver todas (5)" }));
    expect(onViewAll).toHaveBeenCalled();
  });

  it("adds a note and invalidates the client queries", async () => {
    actions.addClienteNotaAction.mockResolvedValue({ ok: true, data: own });
    const { invalidated } = renderNotas();
    fireEvent.click(screen.getByRole("button", { name: /Agregar nota/ }));
    const dialog = await screen.findByRole("dialog");
    const save = within(dialog).getByRole("button", { name: "Guardar nota" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Nota" }), { target: { value: "  Nueva nota  " } });
    fireEvent.click(save);
    await waitFor(() => expect(actions.addClienteNotaAction).toHaveBeenCalledWith({ contactId: CLIENT_ID, body: "Nueva nota" }));
    await waitFor(() => expect(invalidated()).toContainEqual(qk.clientes.ficha(CLIENT_ID)));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("edits a note starting from its text", async () => {
    actions.updateClienteNotaAction.mockResolvedValue({ ok: true, data: own });
    renderNotas();
    fireEvent.click(screen.getByRole("button", { name: "Acciones" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Editar" }));
    const dialog = await screen.findByRole("dialog");
    const box = within(dialog).getByRole("textbox", { name: "Nota" }) as HTMLTextAreaElement;
    expect(box.value).toBe(own.body);
    fireEvent.change(box, { target: { value: "Cambio" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar nota" }));
    await waitFor(() => expect(actions.updateClienteNotaAction).toHaveBeenCalledWith({ id: "n1", body: "Cambio" }));
  });

  it("asks before deleting a note", async () => {
    actions.deleteClienteNotaAction.mockResolvedValue({ ok: true, data: { id: "n1" } });
    renderNotas();
    fireEvent.click(screen.getByRole("button", { name: "Acciones" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Eliminar" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(actions.deleteClienteNotaAction).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(actions.deleteClienteNotaAction).toHaveBeenCalledWith({ id: "n1" }));
  });
});
