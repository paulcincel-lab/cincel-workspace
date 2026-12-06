// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  usePathname: () => "/clientes",
  useSearchParams: () => new URLSearchParams("seccion=potenciales"),
}));
vi.mock("@/lib/actions/page-data/clientes-v2-actions", () => ({
  getClientesPage: vi.fn(),
  getPotencialesPage: vi.fn(),
  getArchivadosPage: vi.fn(),
  getClienteFichaData: vi.fn(),
  getClienteNotasData: vi.fn(),
}));
vi.mock("@/lib/actions/potenciales-actions", () => ({
  createPotencialAction: vi.fn(),
  updatePotencialAction: vi.fn(),
  archivePotencialAction: vi.fn(),
  unarchivePotencialAction: vi.fn(),
}));
vi.mock("@/lib/actions/prospects-actions", () => ({ deleteProspectAction: vi.fn(), restoreProspectAction: vi.fn() }));
vi.mock("@/lib/actions/clientes-actions", () => ({ convertPotencialAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));

import { qk } from "@/lib/query/keys";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import { resetClientesUi, useClientesUi } from "@/lib/stores/clientes-ui";
import type { PotencialesFilters, PotencialesPageData } from "@/lib/types/clientes-v2";

import { PotencialesView } from "./PotencialesView";

const FILTERS: PotencialesFilters = { q: "", tipoProyecto: null, estado: null };

const DATA: PotencialesPageData = {
  kpis: { total: 2, enCotizacion: 1, seguimiento: 0, sinActividad: 1 },
  rows: [
    {
      id: "p1",
      name: "Casa Lomas",
      projectKind: "residencial",
      contactName: "Ana Pérez",
      contactPhone: "+52 55 1234 5678",
      contactEmail: "ana@example.com",
      estado: "propuesta_enviada",
      createdAt: "2026-12-01T12:00:00.000Z",
      lastActivityAt: null,
    },
    {
      id: "p2",
      name: "Oficinas Reforma",
      projectKind: null,
      contactName: null,
      contactPhone: null,
      contactEmail: null,
      estado: "en_revision",
      createdAt: "2026-10-01T12:00:00.000Z",
      lastActivityAt: null,
    },
  ],
};

function renderView(data: PotencialesPageData = DATA) {
  const client = createTestQueryClient();
  client.setQueryData(qk.clientes.potenciales(FILTERS), data);
  return renderWithQueryClient(<PotencialesView filters={FILTERS} />, { client });
}

beforeEach(() => resetClientesUi());
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PotencialesView", () => {
  it("shows the four KPI tiles", () => {
    renderView();
    const tiles = screen.getAllByText(/^(Potenciales|En cotización|Seguimiento|Sin actividad)$/);
    expect(tiles.length).toBeGreaterThanOrEqual(4);
  });

  it("lists the potenciales as a table with no links: they have no page", () => {
    renderView();
    const table = screen.getByRole("table", { name: "Potenciales" });
    expect(within(table).getByText("Casa Lomas")).toBeTruthy();
    expect(within(table).getByText("Ana Pérez")).toBeTruthy();
    expect(within(table).getByText("Propuesta enviada")).toBeTruthy();
    expect(within(table).queryAllByRole("link")).toHaveLength(0);
    expect(within(table).getByText("Sin contacto")).toBeTruthy();
    expect(within(table).getByText("Sin tipo")).toBeTruthy();
  });

  it("has a menu per row", () => {
    renderView();
    expect(screen.getByRole("button", { name: /Acciones de «Casa Lomas»/ })).toBeTruthy();
  });

  it("offers Registro rápido from the empty state and opens the sheet from the store", async () => {
    renderView({ kpis: { total: 0, enCotizacion: 0, seguimiento: 0, sinActividad: 0 }, rows: [] });
    expect(screen.getByText("Todavía no hay potenciales")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Registro rápido" }));
    expect(useClientesUi.getState().quickAddOpen).toBe(true);
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });
});
