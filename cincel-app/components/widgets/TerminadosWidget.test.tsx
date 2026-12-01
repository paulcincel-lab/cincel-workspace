// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { StyleProvider } from "@/components/shell/StyleProvider";
import type { TerminadoRow } from "@/lib/types/proyectos-v2";
import type { PresentationStyle } from "@/lib/types/redesign";

import { TerminadosWidget, entregaLabel, type TerminadosWidgetProps } from "./TerminadosWidget";

const ROWS: TerminadoRow[] = [
  {
    id: "p1",
    name: "Casa Lomas",
    status: "completado",
    closedAt: "2026-10-12",
    finalProgress: 100,
    coverUrl: null,
    managerId: "s1",
    managerName: "Ana Ruiz",
    clientName: "Familia Soto",
    projectKind: "residencial",
    finalProgressPct: 100,
    deliveredOnTime: true,
  },
  {
    id: "p2",
    name: "Oficinas Norte",
    status: "completado",
    closedAt: "2026-05-02",
    finalProgress: 100,
    coverUrl: null,
    managerId: "s2",
    managerName: "Luis Mora",
    clientName: null,
    projectKind: "oficinas",
    finalProgressPct: 96,
    deliveredOnTime: false,
  },
  {
    id: "p3",
    name: "Local Centro",
    status: "cancelado",
    closedAt: "2026-03-01",
    finalProgress: 100,
    coverUrl: null,
    managerId: null,
    managerName: null,
    clientName: null,
    projectKind: null,
    finalProgressPct: 40,
    deliveredOnTime: null,
  },
];

function props(over: Partial<TerminadosWidgetProps> = {}): TerminadosWidgetProps {
  return {
    rows: ROWS,
    kpis: { total: 2, thisYear: 2, onTime: 1, late: 1 },
    query: "",
    onQueryChange: vi.fn(),
    responsable: null,
    responsables: [
      { id: "s1", name: "Ana Ruiz" },
      { id: "s2", name: "Luis Mora" },
    ],
    onResponsableChange: vi.fn(),
    incluirCancelados: false,
    onIncluirCanceladosChange: vi.fn(),
    onReabrir: vi.fn(),
    hasMore: false,
    loadingMore: false,
    onLoadMore: vi.fn(),
    ...over,
  };
}

function renderIn(style: PresentationStyle, p: TerminadosWidgetProps) {
  return render(
    <StyleProvider style={style} scope="staff">
      <TerminadosWidget {...p} />
    </StyleProvider>,
  );
}

afterEach(() => cleanup());

describe("entregaLabel", () => {
  it("names on time, late and cancelled; nothing without an end date", () => {
    expect(entregaLabel({ status: "completado", deliveredOnTime: true })).toBe("A tiempo");
    expect(entregaLabel({ status: "completado", deliveredOnTime: false })).toBe("Con retraso");
    expect(entregaLabel({ status: "cancelado", deliveredOnTime: null })).toBe("Cancelado");
    expect(entregaLabel({ status: "completado", deliveredOnTime: null })).toBe("");
  });
});

describe("TerminadosWidget", () => {
  it.each(["visual", "esencial", "analitico"] as const)("%s: shows the KPI row and every project", (style) => {
    renderIn(style, props());
    expect(screen.getByText("Terminados")).toBeTruthy();
    expect(screen.getByText("Este año")).toBeTruthy();
    expect(screen.getAllByText("A tiempo").length).toBeGreaterThan(0);
    expect(screen.getByText("Casa Lomas")).toBeTruthy();
    expect(screen.getByText("Familia Soto")).toBeTruthy();
    expect(screen.getByText("Oficinas Norte")).toBeTruthy();
    expect(screen.getByText("Local Centro")).toBeTruthy();
  });

  it("links each project to its page", () => {
    renderIn("analitico", props());
    expect(screen.getByRole("link", { name: "Casa Lomas" }).getAttribute("href")).toBe("/proyectos/p1");
  });

  it("Reabrir in the row menu reports the project", async () => {
    const onReabrir = vi.fn();
    renderIn("analitico", props({ onReabrir }));
    fireEvent.click(screen.getByRole("button", { name: "Acciones de «Casa Lomas»" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Reabrir" }));
    expect(onReabrir).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" }));
  });

  it("has no row menu when the viewer cannot reopen", () => {
    renderIn("analitico", props({ onReabrir: undefined }));
    expect(screen.queryByRole("button", { name: /^Acciones de/ })).toBeNull();
  });

  it("Incluir cancelados reports the switch", () => {
    const onIncluirCanceladosChange = vi.fn();
    renderIn("visual", props({ onIncluirCanceladosChange }));
    fireEvent.click(screen.getByRole("switch", { name: "Incluir cancelados" }));
    expect(onIncluirCanceladosChange).toHaveBeenCalledWith(true);
  });

  it("the search reports what is typed", () => {
    const onQueryChange = vi.fn();
    renderIn("visual", props({ onQueryChange }));
    fireEvent.change(screen.getByLabelText("Buscar proyecto terminado"), { target: { value: "lomas" } });
    expect(onQueryChange).toHaveBeenCalledWith("lomas");
  });

  it("Cargar más asks for the next page only while there is one", () => {
    const onLoadMore = vi.fn();
    const { unmount } = renderIn("analitico", props({ hasMore: true, onLoadMore }));
    fireEvent.click(screen.getByRole("button", { name: /Cargar más/ }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
    unmount();
    renderIn("analitico", props({ hasMore: false }));
    expect(screen.queryByRole("button", { name: /Cargar más/ })).toBeNull();
  });

  it("shows the empty state with no projects", () => {
    renderIn("visual", props({ rows: [] }));
    expect(screen.getByText("Aún no hay proyectos terminados")).toBeTruthy();
  });
});
