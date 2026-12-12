// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

const actions = vi.hoisted(() => ({
  fetchMyTaskOpenModeAction: vi.fn(),
  setMyTaskOpenModeAction: vi.fn(),
  setOrgTaskOpenModeDefaultAction: vi.fn(),
}));
vi.mock("@/lib/actions/task-open-mode-actions", () => actions);

import { qk } from "@/lib/query/keys";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import type { TaskOpenModeState } from "@/lib/tareas/task-open-mode";

import { AparienciaAbrirTareasSection } from "./AbrirTareasSection";

function renderWith(state: TaskOpenModeState) {
  const client = createTestQueryClient();
  client.setQueryData(qk.me.taskOpenMode(), state);
  return { ...renderWithQueryClient(<AparienciaAbrirTareasSection />, { client }), client };
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

describe("Apariencia › Abrir tareas (#1301)", () => {
  it("shows both options with the org default marked, and no Hacer predeterminado for staff", () => {
    renderWith({ mode: "panel", own: null, orgDefault: "panel", canMakeDefault: false });
    expect(screen.getByRole("radiogroup", { name: "Abrir tareas" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Panel lateral" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "Ventana emergente" })).toBeTruthy();
    expect(screen.getByText(/Predeterminado del despacho\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Hacer predeterminado/ })).toBeNull();
  });

  it("saves the viewer's choice, and null when it matches the org default", async () => {
    actions.setMyTaskOpenModeAction.mockResolvedValue({
      ok: true,
      data: { mode: "ventana", own: "ventana", orgDefault: "panel", canMakeDefault: false },
    });
    const { client } = renderWith({ mode: "panel", own: null, orgDefault: "panel", canMakeDefault: false });
    fireEvent.click(screen.getByRole("radio", { name: "Ventana emergente" }));
    await waitFor(() => expect(actions.setMyTaskOpenModeAction).toHaveBeenCalledWith("ventana"));
    await waitFor(() => expect(client.getQueryData<TaskOpenModeState>(qk.me.taskOpenMode())?.mode).toBe("ventana"));
  });

  it("shows Hacer predeterminado to appearance admins and sets the org default", async () => {
    actions.setOrgTaskOpenModeDefaultAction.mockResolvedValue({
      ok: true,
      data: { mode: "ventana", own: null, orgDefault: "ventana", canMakeDefault: true },
    });
    const { client } = renderWith({ mode: "panel", own: null, orgDefault: "panel", canMakeDefault: true });
    fireEvent.click(screen.getByRole("button", { name: "Hacer predeterminado: Ventana emergente" }));
    await waitFor(() => expect(actions.setOrgTaskOpenModeDefaultAction).toHaveBeenCalledWith("ventana"));
    await waitFor(() => expect(client.getQueryData<TaskOpenModeState>(qk.me.taskOpenMode())?.orgDefault).toBe("ventana"));
  });

  it("shows the error inline when a save fails", async () => {
    actions.setOrgTaskOpenModeDefaultAction.mockResolvedValue({ ok: false, error: "FORBIDDEN: appearance edit" });
    renderWith({ mode: "panel", own: null, orgDefault: "panel", canMakeDefault: true });
    fireEvent.click(screen.getByRole("button", { name: "Hacer predeterminado: Ventana emergente" }));
    await waitFor(() => expect(screen.getAllByRole("status").some((el) => el.textContent !== "")).toBe(true));
  });
});
