// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  usePathname: () => "/clientes",
  useSearchParams: () => new URLSearchParams("seccion=activos"),
}));
vi.mock("@/lib/actions/page-data/clientes-v2-actions", () => ({
  getClientesPage: vi.fn(),
  getPotencialesPage: vi.fn(),
  getArchivadosPage: vi.fn(),
  getClienteFichaData: vi.fn(),
  getClienteNotasData: vi.fn(),
}));
vi.mock("@/lib/actions/clientes-actions", () => ({ createClienteAction: vi.fn(), updateClienteAction: vi.fn() }));
// The archive confirmation has its own tests; here it only shows who it was opened for.
vi.mock("@/components/clientes/ArchiveClienteDialog", () => ({
  ArchiveClienteDialog: ({ client }: { client: { name: string } | null }) => (client ? <p>Archivar {client.name}</p> : null),
}));

import { qk } from "@/lib/query/keys";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import { useSessionStore } from "@/lib/stores/session-store";
import { resetClientesUi, useClientesUi } from "@/lib/stores/clientes-ui";
import type { ClientesFilters, ClientesPageData, ClienteRow } from "@/lib/types/clientes-v2";
import type { SessionAccess } from "@/lib/auth/session";

import { ClientesView } from "./ClientesView";

const FILTERS: ClientesFilters = { q: "", estado: null, tipo: null, giro: null, orderBy: "name", orderDir: "asc" };

const ROW: ClienteRow = {
  id: "c1",
  name: "Platzi",
  legalName: "Platzi, S.A. de C.V.",
  kind: "empresa",
  industry: "Educación",
  projectCount: 3,
  lastProject: { id: "p1", name: "Reforma 373" },
  estado: "en_curso",
  relationSince: "2024-03-05",
  coverUrl: null,
};

function data(patch: Partial<ClientesPageData> = {}): ClientesPageData {
  return {
    counts: { activos: 2, potenciales: 4, archivados: 1 },
    kpis: { total: 3, activos: 2, potenciales: 4, enPropuesta: 1 },
    rows: [ROW, { ...ROW, id: "c2", name: "Acme", legalName: null, industry: null, projectCount: 1, lastProject: null, estado: "activo" }],
    giros: ["Educación"],
    nextCursor: null,
    ...patch,
  };
}

function signIn(access: string) {
  useSessionStore.setState({
    access: {
      status: "active",
      user: { id: "s1", name: "Ana", email: "ana@example.test", role: access, area: null, active: true, access },
    } as unknown as SessionAccess,
  });
}

function renderView(page: ClientesPageData, filters: ClientesFilters = FILTERS) {
  const client = createTestQueryClient();
  client.setQueryData(qk.clientes.list(filters), page);
  return renderWithQueryClient(<ClientesView filters={filters} />, { client });
}

beforeAll(() => {
  Element.prototype.scrollIntoView ??= () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  resetClientesUi();
  useSessionStore.setState({ access: { status: "guest", user: null } });
});

describe("ClientesView", () => {
  it("shows the header, the tabs with counts, the four tiles and the table columns", () => {
    signIn("Administrador");
    renderView(data());
    expect(screen.getByRole("heading", { name: "Clientes" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Nuevo registro/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Potenciales/ }).textContent).toContain("4");
    expect(screen.getByRole("tab", { name: /Archivados/ }).textContent).toContain("1");
    for (const label of ["Clientes totales", "Clientes activos", "En propuesta"]) expect(screen.getByText(label)).toBeTruthy();
    const table = screen.getByRole("table", { name: "Clientes" });
    for (const header of ["Cliente", "Giro", "Proyectos", "Último proyecto", "Estado", "Relación desde"]) {
      expect(within(table).getByRole("columnheader", { name: header })).toBeTruthy();
    }
    expect(within(table).getByRole("link", { name: "Platzi" }).getAttribute("href")).toBe("/clientes/c1");
    expect(within(table).getByText("Platzi, S.A. de C.V.")).toBeTruthy();
    expect(within(table).getByText("3 proyectos")).toBeTruthy();
    expect(within(table).getByRole("link", { name: "Reforma 373" }).getAttribute("href")).toBe("/proyectos/p1");
    expect(within(table).getByText("En curso")).toBeTruthy();
    expect(within(table).getAllByText("5 mar 2024").length).toBeGreaterThan(0);
  });

  it("has no grid or list toggle", () => {
    signIn("Administrador");
    renderView(data());
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("opens the client page when a row is clicked", () => {
    signIn("Administrador");
    renderView(data());
    fireEvent.click(screen.getByText("Platzi, S.A. de C.V."));
    expect(nav.push).toHaveBeenCalledWith("/clientes/c1");
  });

  it("opens the form of a client from the row menu", async () => {
    signIn("Administrador");
    renderView(data());
    fireEvent.click(screen.getByRole("button", { name: "Acciones de «Platzi»" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Editar" }));
    expect(useClientesUi.getState().clienteForm).toBe("c1");
  });

  it("opens the archive confirmation from the row menu", async () => {
    signIn("Administrador");
    renderView(data());
    fireEvent.click(screen.getByRole("button", { name: "Acciones de «Acme»" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Archivar" }));
    expect(screen.getByText("Archivar Acme")).toBeTruthy();
  });

  it("writes the search to the URL after the debounce", () => {
    vi.useFakeTimers();
    try {
      signIn("Administrador");
      renderView(data());
      fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente" }), { target: { value: "plat" } });
      expect(nav.replace).not.toHaveBeenCalled();
      vi.advanceTimersByTime(350);
      expect(nav.replace).toHaveBeenCalledWith("/clientes?seccion=activos&q=plat", { scroll: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the empty state with Nuevo cliente when there are no clients", () => {
    signIn("Administrador");
    renderView(data({ rows: [], kpis: { total: 0, activos: 0, potenciales: 0, enPropuesta: 0 } }));
    expect(screen.getByText("Aún no hay clientes")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Nuevo cliente" }));
    expect(useClientesUi.getState().clienteForm).toBe("nuevo");
  });

  it("offers to clear the filters when none match", () => {
    signIn("Administrador");
    renderView(data({ rows: [] }), { ...FILTERS, q: "zzz" });
    expect(screen.getByText("Ningún cliente coincide con los filtros.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(nav.replace).toHaveBeenCalledWith("/clientes?seccion=activos", { scroll: false });
  });

  it("shows Cargar más only with a next cursor", () => {
    signIn("Administrador");
    renderView(data({ nextCursor: "abc" }));
    expect(screen.getByRole("button", { name: /Cargar más/ })).toBeTruthy();
  });
});
