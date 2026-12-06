// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push }), usePathname: () => "/clientes/c1" }));
vi.mock("@/lib/actions/contacts-actions", () => ({ setContactPeopleAction: vi.fn(), deleteContactAction: vi.fn() }));
vi.mock("@/lib/actions/clientes-actions", () => ({
  createClienteAction: vi.fn(),
  updateClienteAction: vi.fn(),
  archiveClientAction: vi.fn(),
  restoreClientAction: vi.fn(),
  addClienteNotaAction: vi.fn(),
  updateClienteNotaAction: vi.fn(),
  deleteClienteNotaAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { qk } from "@/lib/query/keys";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import { resetClientesUi, useClientesUi } from "@/lib/stores/clientes-ui";
import type { ClienteFicha } from "@/lib/types/clientes-v2";

import { ClienteDocumentos } from "./ClienteDocumentos";
import { ClienteFichaPage } from "./ClienteFichaPage";
import { ClienteResumen } from "./ClienteResumen";

const ID = "00000000-0000-4000-8000-000000001275";

const FICHA: ClienteFicha = {
  id: ID,
  name: "Platzi",
  kind: "empresa",
  email: "contacto@platzi.com",
  phone: "+52 55 5283 9400",
  coverUrl: null,
  archivedAt: null,
  info: { legalName: "Platzi, S.A. de C.V.", industry: "Tecnología", address: null, website: "www.platzi.com", acquisitionChannel: null },
  contacts: [
    { id: "p1", name: "Raymond Pérez", role: "Head of Facilities", phone: "55 1", email: "r@platzi.com", isPrimary: true },
    { id: "p2", name: "Mariana Salazar", role: "Ops", phone: null, email: null, isPrimary: false },
  ],
  relation: { estado: "activo", since: "2024-03-01", projectsDone: 2, projectsInProgress: 1, lastProject: { id: "pr1", name: "Platzi – Reforma 373" }, level: 70 },
  projects: [
    { id: "pr1", name: "Platzi – Reforma 373", coverUrl: null, scope: "Remodelación", surfaceM2: 158, estado: "terminado", startDate: "2026-09-01", endDate: "2026-10-30" },
  ],
  documents: [
    { driveFileId: "d1", name: "Contrato marco.pdf", mimeType: "application/pdf", projectId: "pr1", projectName: "Platzi – Reforma 373", modifiedAt: "2024-03-15T12:00:00.000Z", webViewLink: "https://drive.example/d1" },
  ],
  notes: { latest: [], total: 0 },
  can: { edit: true, archive: true, delete: true },
};

beforeEach(() => resetClientesUi());
afterEach(cleanup);

describe("ClienteResumen", () => {
  it("shows every block of the slide", () => {
    renderWithQueryClient(<ClienteResumen ficha={FICHA} />);
    for (const title of ["Información del cliente", "Contactos principales", "Relación con Cincel", "Proyectos con Platzi", "Documentos del cliente", "Notas y seguimiento"]) {
      expect(screen.getByText(title)).toBeTruthy();
    }
    expect(screen.getByText("Platzi, S.A. de C.V.")).toBeTruthy();
    expect(screen.getByText("Marzo 2024")).toBeTruthy();
    expect(screen.getByText("Activo")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Nivel de relación" })).toBeTruthy();
    expect(screen.getByText("Ver todos los proyectos")).toBeTruthy();
    expect(screen.getByText("15 mar 2024")).toBeTruthy();
  });

  it("links mail and phone of each contact and opens the contact drawer", () => {
    renderWithQueryClient(<ClienteResumen ficha={FICHA} />);
    expect(screen.getByRole("link", { name: "Escribir a Raymond Pérez" }).getAttribute("href")).toBe("mailto:r@platzi.com");
    expect(screen.getByRole("link", { name: "Llamar a Raymond Pérez" }).getAttribute("href")).toBe("tel:551");
    expect((screen.getByRole("button", { name: /Escribir a Mariana Salazar/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Agregar contacto/ }));
    expect(useClientesUi.getState().contactoSheet).toBe("nuevo");
  });

  it("hides the nivel de relación without a level", () => {
    renderWithQueryClient(<ClienteResumen ficha={{ ...FICHA, relation: { ...FICHA.relation, level: null } }} />);
    expect(screen.queryByText("Nivel de relación")).toBeNull();
  });

  it("hides edit controls from a viewer who cannot edit", () => {
    renderWithQueryClient(<ClienteResumen ficha={{ ...FICHA, can: { edit: false, archive: false, delete: false } }} />);
    expect(screen.queryByRole("button", { name: /Agregar contacto/ })).toBeNull();
  });
});

describe("ClienteDocumentos", () => {
  it("says when the Drive listing is not available", () => {
    renderWithQueryClient(<ClienteDocumentos documents={null} />);
    expect(screen.getByText(/no están disponibles/)).toBeTruthy();
  });

  it("says when there are none", () => {
    renderWithQueryClient(<ClienteDocumentos documents={[]} />);
    expect(screen.getByText("0 archivos")).toBeTruthy();
    expect(screen.getByText(/Todavía no hay documentos/)).toBeTruthy();
  });
});

describe("ClienteFichaPage", () => {
  function renderPage(tab: React.ComponentProps<typeof ClienteFichaPage>["tab"], ficha: ClienteFicha | null = FICHA) {
    const client = createTestQueryClient();
    client.setQueryData(qk.clientes.ficha(ID), ficha);
    return renderWithQueryClient(<ClienteFichaPage clientId={ID} tab={tab} />, { client });
  }

  it("shows the breadcrumb, the header and the five tabs", () => {
    renderPage("resumen");
    expect(screen.getByRole("heading", { level: 1, name: "Platzi" })).toBeTruthy();
    expect(screen.getByText("Cliente corporativo")).toBeTruthy();
    expect(screen.getByRole("link", { name: /contacto@platzi.com/ }).getAttribute("href")).toBe("mailto:contacto@platzi.com");
    expect(screen.getByRole("link", { name: /\+52 55 5283 9400/ }).getAttribute("href")).toBe("tel:+525552839400");
    expect(screen.getByRole("button", { name: "Editar cliente" })).toBeTruthy();
    const tabs = screen.getByRole("navigation", { name: "Secciones del cliente" });
    expect(tabs.querySelectorAll("a")).toHaveLength(5);
    expect(screen.getByRole("tab", { name: /Contactos/ }).getAttribute("href")).toBe(`/clientes/${ID}?tab=contactos`);
  });

  it("hides Editar cliente and the menu without permissions", () => {
    renderPage("resumen", { ...FICHA, can: { edit: false, archive: false, delete: false } });
    expect(screen.queryByRole("button", { name: "Editar cliente" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Más acciones" })).toBeNull();
  });

  it("opens the edit form from Editar cliente", () => {
    renderPage("resumen");
    fireEvent.click(screen.getByRole("button", { name: "Editar cliente" }));
    expect(useClientesUi.getState().clienteForm).toBe(ID);
  });

  it("renders the projects table on its tab", () => {
    renderPage("proyectos");
    expect(screen.getByRole("columnheader", { name: "Superficie" })).toBeTruthy();
    expect(screen.getByText("158 m²")).toBeTruthy();
    expect(screen.getByText("30 oct 2026")).toBeTruthy();
  });

  it("renders the contacts list on its tab", () => {
    renderPage("contactos");
    expect(screen.getByText("Principal")).toBeTruthy();
    expect(screen.getByText("Mariana Salazar")).toBeTruthy();
  });

  it("says so when the client does not exist", () => {
    renderPage("resumen", null);
    expect(screen.getByText("Cliente no encontrado")).toBeTruthy();
  });
});
