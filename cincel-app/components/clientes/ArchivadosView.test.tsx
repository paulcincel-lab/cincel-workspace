// @vitest-environment happy-dom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { qk } from "@/lib/query/keys";
import { createTestQueryClient } from "@/lib/query/test-utils";
import type { ArchivadosFilters, ArchivadosPageData } from "@/lib/types/clientes-v2";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/clientes",
  useSearchParams: () => new URLSearchParams("seccion=archivados"),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const restoreClientAction = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions/clientes-actions", () => ({ restoreClientAction }));
const toastFn = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastFn }));
const caps = vi.hoisted(() => ({ canEditClient: true }));
vi.mock("@/lib/auth/permissions", () => ({ resolveClientsCapabilities: () => caps }));
vi.mock("@/lib/stores/session-store", () => ({
  selectCurrentUser: (s: unknown) => s,
  useSessionStore: (select: (s: unknown) => unknown) => select({ member: { id: "u1" } }),
}));
vi.mock("@/lib/actions/page-data/clientes-v2-actions", () => ({ getArchivadosPage: vi.fn() }));

import { ArchivadosView } from "./ArchivadosView";

const FILTERS: ArchivadosFilters = { q: "", giro: null };
const DATA: ArchivadosPageData = {
  giros: ["Retail"],
  rows: [
    {
      id: "c1",
      name: "Grupo Alfa",
      legalName: "Alfa SA de CV",
      industry: "Retail",
      projectCount: 2,
      lastProject: { id: "p1", name: "Tienda Centro" },
      archivedAt: "2026-12-01T15:00:00Z",
      coverUrl: null,
    },
  ],
};

function renderView(filters: ArchivadosFilters = FILTERS, data: ArchivadosPageData = DATA) {
  const qc = createTestQueryClient();
  qc.setQueryData(qk.clientes.archivados(filters), data);
  return {
    qc,
    ...render(
      <QueryClientProvider client={qc}>
        <ArchivadosView filters={filters} />
      </QueryClientProvider>,
    ),
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  caps.canEditClient = true;
});

describe("ArchivadosView", () => {
  it("shows the note and the row columns", () => {
    renderView();
    expect(screen.getByText(/Base de datos de clientes archivados/)).toBeTruthy();
    expect(screen.getByText("Grupo Alfa")).toBeTruthy();
    expect(screen.getByText("Alfa SA de CV")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Tienda Centro" }).getAttribute("href")).toBe("/proyectos/p1");
    expect(screen.getByText("1 dic 2026")).toBeTruthy();
  });

  it("restores a client and takes the row out", async () => {
    restoreClientAction.mockResolvedValue({ ok: true, data: { id: "c1" } });
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Restaurar «Grupo Alfa»" }));
    await waitFor(() => expect(restoreClientAction).toHaveBeenCalledWith({ id: "c1" }));
    await waitFor(() => expect(screen.queryByText("Grupo Alfa")).toBeNull());
    expect(toastFn.success).toHaveBeenCalledWith("«Grupo Alfa» volvió a Clientes");
  });

  it("hides Restaurar without permission to edit clients", () => {
    caps.canEditClient = false;
    renderView();
    expect(screen.queryByRole("button", { name: /Restaurar/ })).toBeNull();
  });

  it("explains an empty database and an empty search", () => {
    const { unmount } = renderView(FILTERS, { rows: [], giros: [] });
    expect(screen.getByText("No hay clientes archivados")).toBeTruthy();
    unmount();
    renderView({ q: "zzz", giro: null }, { rows: [], giros: [] });
    expect(screen.getByText("Ningún cliente archivado coincide con la búsqueda")).toBeTruthy();
  });

  it("writes the search to the URL after a pause", async () => {
    renderView();
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente archivado" }), { target: { value: "alfa" } });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/clientes?seccion=archivados&q=alfa", { scroll: false }));
  });
});
