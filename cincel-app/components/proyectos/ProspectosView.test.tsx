// @vitest-environment happy-dom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ProspectosView } from "@/components/proyectos/ProspectosView";
import { ProspectQuickAdd } from "@/components/widgets/ProspectQuickAdd";
import { prospectActions, type ProspectosLayoutProps } from "@/components/widgets/prospectos-parts";
import type { CellEdit } from "@/components/widgets/editable-cell";
import { createTestQueryClient } from "@/lib/query/test-utils";
import type { ProspectRow } from "@/lib/types/proyectos-v2";

vi.mock("@/lib/actions/page-data/catalog-actions", () => ({
  fetchCatalogContacts: vi.fn(async () => [{ id: "c1", name: "Ana Ruiz", type: "cliente" }]),
  fetchCatalogStaff: vi.fn(async () => []),
}));
vi.mock("@/lib/actions/prospects-actions", () => ({ updateProspectAction: vi.fn(async () => ({ ok: true, data: null })) }));

function row(id: string, over: Partial<ProspectRow> = {}): ProspectRow {
  return {
    id,
    name: `Casa ${id}`,
    stage: "en_revision",
    estimatedValueMxn: 1_200_000,
    nextStepOn: "2026-12-10",
    nextStepNote: "Llamar al cliente",
    projectKind: "residencial",
    scope: null,
    clientId: null,
    clientName: "Ana Ruiz",
    coverUrl: null,
    managerId: null,
    managerName: "Luis Paz",
    lastActivityAt: "2026-11-28T10:00:00Z",
    lastActivityText: "Prospecto registrado",
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-11-01T00:00:00Z",
    ...over,
  };
}

const noopEdit = {
  kind: "select",
  options: () => [],
  value: () => null,
  commit: async () => ({ ok: true as const, data: null }),
} satisfies CellEdit<ProspectRow>;

function props(rows: ProspectRow[], handlers = { onEdit: vi.fn(), onPromote: vi.fn(), onDelete: vi.fn() }): ProspectosLayoutProps {
  return {
    rows,
    totalCount: rows.length,
    recentIds: [],
    edits: { stage: noopEdit, nextStep: noopEdit },
    canEdit: () => true,
    quickAdd: () => <ProspectQuickAdd onAdd={vi.fn()} />,
    actions: (r) => prospectActions(r, handlers),
  };
}

function renderView(p: ProspectosLayoutProps) {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <ProspectosView {...p} />
    </QueryClientProvider>,
  );
}

afterEach(() => cleanup());

describe("ProspectosView", () => {
  it("is a table with the slide's columns, the quick-add row first and no row links", () => {
    const { container } = renderView(props([row("1"), row("2", { stage: "seguimiento" })]));
    const headers = [...container.querySelectorAll("th")].map((th) => th.textContent?.trim());
    expect(headers).toEqual(["Proyecto", "Cliente", "Estado", "Valor estimado", "Responsable", "Última actividad", "Próximo paso", "Acciones"]);
    const body = container.querySelectorAll("tbody tr");
    expect(body[0]?.getAttribute("data-slot")).toBe("quick-add-row");
    expect(body).toHaveLength(3);
    expect(container.querySelector("tbody a")).toBeNull();
    expect(screen.getByLabelText("Acciones de «Casa 1»")).toBeTruthy();
  });

  it("shows the next step's date and note in the row, and says Sin fecha for a note without a date", () => {
    const { container } = renderView(props([row("1"), row("2", { nextStepOn: null })]));
    const cells = [...container.querySelectorAll("tbody tr")].map((tr) => tr.querySelectorAll("td")[6]?.textContent ?? "");
    expect(cells[1]).toContain("10 dic");
    expect(cells[1]).toContain("Llamar al cliente");
    expect(cells[2]).toContain("Sin fecha");
    expect(cells[2]).toContain("Llamar al cliente");
  });

  it("shows the empty state, and a different one when a filter hides everything", () => {
    renderView(props([]));
    expect(screen.getByText("Todavía no hay prospectos")).toBeTruthy();
    cleanup();
    renderView({ ...props([]), totalCount: 3 });
    expect(screen.getByText("Ningún prospecto coincide con el filtro")).toBeTruthy();
  });

  it("the ⋯ menu offers Editar, Pasar a En proceso and Borrar prospecto", () => {
    const handlers = { onEdit: vi.fn(), onPromote: vi.fn(), onDelete: vi.fn() };
    renderView(props([row("1")], handlers));
    fireEvent.click(screen.getByLabelText("Acciones de «Casa 1»"));
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Editar", "Pasar a En proceso", "Borrar prospecto"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Borrar prospecto" }));
    expect(handlers.onDelete).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }));
  });
});

describe("ProspectQuickAdd", () => {
  function renderAdd(onAdd = vi.fn()) {
    return render(
      <QueryClientProvider client={createTestQueryClient()}>
        <table>
          <tbody>
            <ProspectQuickAdd onAdd={onAdd} />
          </tbody>
        </table>
      </QueryClientProvider>,
    );
  }

  it("adds from the keyboard: name, Tab to the value, Enter; then clears for the next one", () => {
    const onAdd = vi.fn();
    renderAdd(onAdd);
    const name = screen.getByLabelText("Nombre del prospecto") as HTMLInputElement;
    fireEvent.change(name, { target: { value: "  Casa Lomas " } });
    fireEvent.change(screen.getByLabelText("Valor estimado en MXN"), { target: { value: "$1,500,000" } });
    fireEvent.keyDown(name, { key: "Enter" });
    expect(onAdd).toHaveBeenCalledWith({ name: "Casa Lomas", client: null, estimatedValueMxn: 1_500_000 });
    expect(name.value).toBe("");
    expect((screen.getByLabelText("Valor estimado en MXN") as HTMLInputElement).value).toBe("");
  });

  it("adds with the Agregar button and lines the fields up under their columns", () => {
    const onAdd = vi.fn();
    renderAdd(onAdd);
    fireEvent.change(screen.getByLabelText("Nombre del prospecto"), { target: { value: "Casa Lomas" } });
    const row = document.querySelector('[data-slot="quick-add-row"]') as HTMLElement;
    expect(row.querySelector('[data-slot="quick-add-photo"]')).not.toBeNull();
    const cells = Array.from(row.querySelectorAll("td"));
    expect(cells.reduce((sum, td) => sum + td.colSpan, 0)).toBe(8);
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    expect(onAdd).toHaveBeenCalledWith({ name: "Casa Lomas", client: null, estimatedValueMxn: null });
  });

  it("does not add without a name and says why", () => {
    const onAdd = vi.fn();
    renderAdd(onAdd);
    fireEvent.keyDown(screen.getByLabelText("Nombre del prospecto"), { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();
    expect(within(document.body).getByRole("alert").textContent).toContain("nombre");
  });

  it("does not add a value that is not a number", () => {
    const onAdd = vi.fn();
    renderAdd(onAdd);
    fireEvent.change(screen.getByLabelText("Nombre del prospecto"), { target: { value: "Casa" } });
    fireEvent.change(screen.getByLabelText("Valor estimado en MXN"), { target: { value: "mucho" } });
    fireEvent.keyDown(screen.getByLabelText("Nombre del prospecto"), { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("announces that the prospect enters as En revisión", () => {
    renderAdd();
    expect(screen.getByText(/Entra como En revisión/)).toBeTruthy();
  });
});
