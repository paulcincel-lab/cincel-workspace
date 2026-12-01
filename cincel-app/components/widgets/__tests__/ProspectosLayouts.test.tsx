// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StyleProvider } from "@/components/shell/StyleProvider";
import { ProspectQuickAdd } from "@/components/widgets/ProspectQuickAdd";
import { ProspectosAnaliticoLayout } from "@/components/widgets/ProspectosAnaliticoLayout";
import { ProspectosEsencialLayout } from "@/components/widgets/ProspectosEsencialLayout";
import { ProspectosVisualLayout } from "@/components/widgets/ProspectosVisualLayout";
import { prospectActions, type ProspectosLayoutProps } from "@/components/widgets/prospectos-parts";
import type { CellEdit } from "@/components/widgets/editable-cell";
import { createTestQueryClient } from "@/lib/query/test-utils";
import type { PresentationStyle } from "@/lib/types/redesign";
import type { ProspectRow } from "@/lib/types/proyectos-v2";
import { QueryClientProvider } from "@tanstack/react-query";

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
    quickAdd: (variant, colSpan) => <ProspectQuickAdd variant={variant} colSpan={colSpan} onAdd={vi.fn()} />,
    actions: (r) => prospectActions(r, handlers),
  };
}

function renderIn(style: PresentationStyle, ui: React.ReactNode) {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <StyleProvider style={style} scope="staff">
        {ui}
      </StyleProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => cleanup());

describe("Prospectos layouts per Estilo", () => {
  const rows = [row("1"), row("2", { stage: "seguimiento" })];

  it("Analítico: a table with the slide's columns, the quick-add row first and no row links", () => {
    const { container } = renderIn("analitico", <ProspectosAnaliticoLayout {...props(rows)} />);
    const headers = [...container.querySelectorAll("th")].map((th) => th.textContent?.trim());
    expect(headers).toEqual(["Proyecto", "Cliente", "Estado", "Valor estimado", "Responsable", "Última actividad", "Próximo paso", "Acciones"]);
    const body = container.querySelectorAll("tbody tr");
    expect(body[0]?.getAttribute("data-slot")).toBe("quick-add-row");
    expect(body).toHaveLength(3);
    expect(container.querySelector("tbody a")).toBeNull();
    expect(screen.getByLabelText("Acciones de «Casa 1»")).toBeTruthy();
  });

  it("Visual: cards grouped by Estado, only the stages with prospects", () => {
    const { container } = renderIn("visual", <ProspectosVisualLayout {...props(rows)} />);
    const groups = [...container.querySelectorAll("section")].map((s) => s.getAttribute("aria-label"));
    expect(groups).toEqual(["En revisión", "Seguimiento"]);
    expect(container.querySelectorAll("[data-prospect-id]")).toHaveLength(2);
  });

  it("Esencial: a flat list of soft cards", () => {
    const { container } = renderIn("esencial", <ProspectosEsencialLayout {...props(rows)} />);
    expect(container.querySelectorAll("li[data-prospect-id]")).toHaveLength(2);
    expect(container.querySelector("table")).toBeNull();
  });

  it("shows the empty state with the quick-add above it, and a different one when a filter hides everything", () => {
    renderIn("esencial", <ProspectosEsencialLayout {...props([])} />);
    expect(screen.getByText("Todavía no hay prospectos")).toBeTruthy();
    cleanup();
    renderIn("esencial", <ProspectosEsencialLayout {...{ ...props([]), totalCount: 3 }} />);
    expect(screen.getByText("Ningún prospecto coincide con el filtro")).toBeTruthy();
  });

  it("the ⋯ menu offers Editar, Pasar a En proceso and Borrar prospecto", () => {
    const handlers = { onEdit: vi.fn(), onPromote: vi.fn(), onDelete: vi.fn() };
    renderIn("esencial", <ProspectosEsencialLayout {...props([row("1")], handlers)} />);
    fireEvent.click(screen.getByLabelText("Acciones de «Casa 1»"));
    const menu = screen.getAllByRole("menuitem").map((i) => i.textContent);
    expect(menu).toEqual(["Editar", "Pasar a En proceso", "Borrar prospecto"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Borrar prospecto" }));
    expect(handlers.onDelete).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }));
  });
});

describe("ProspectQuickAdd", () => {
  it("adds from the keyboard: name, Tab to the value, Enter; then clears for the next one", () => {
    const onAdd = vi.fn();
    renderIn("esencial", <ProspectQuickAdd variant="card" onAdd={onAdd} />);
    const name = screen.getByLabelText("Nombre del prospecto") as HTMLInputElement;
    fireEvent.change(name, { target: { value: "  Casa Lomas " } });
    fireEvent.change(screen.getByLabelText("Valor estimado en MXN"), { target: { value: "$1,500,000" } });
    fireEvent.keyDown(name, { key: "Enter" });
    expect(onAdd).toHaveBeenCalledWith({ name: "Casa Lomas", client: null, estimatedValueMxn: 1_500_000 });
    expect(name.value).toBe("");
    expect((screen.getByLabelText("Valor estimado en MXN") as HTMLInputElement).value).toBe("");
  });

  it("does not add without a name and says why", () => {
    const onAdd = vi.fn();
    renderIn("esencial", <ProspectQuickAdd variant="card" onAdd={onAdd} />);
    fireEvent.keyDown(screen.getByLabelText("Nombre del prospecto"), { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();
    expect(within(document.body).getByRole("alert").textContent).toContain("nombre");
  });

  it("does not add a value that is not a number", () => {
    const onAdd = vi.fn();
    renderIn("esencial", <ProspectQuickAdd variant="card" onAdd={onAdd} />);
    fireEvent.change(screen.getByLabelText("Nombre del prospecto"), { target: { value: "Casa" } });
    fireEvent.change(screen.getByLabelText("Valor estimado en MXN"), { target: { value: "mucho" } });
    fireEvent.keyDown(screen.getByLabelText("Nombre del prospecto"), { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("announces that the prospect enters as En revisión", () => {
    renderIn("esencial", <ProspectQuickAdd variant="card" onAdd={vi.fn()} />);
    expect(screen.getByText(/Entra como En revisión/)).toBeTruthy();
  });
});
