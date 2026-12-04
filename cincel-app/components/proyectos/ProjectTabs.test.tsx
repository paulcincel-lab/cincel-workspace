// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/proyectos/p1", useRouter: () => router }));
vi.mock("@/lib/actions/projects-actions", () => ({
  deleteProjectAction: vi.fn(async (id: string) => ({ ok: true, data: { id, deletedTaskCount: 3 } })),
  restoreProjectAction: vi.fn(async (id: string) => ({ ok: true, data: { id, restoredTaskCount: 3 } })),
}));
vi.mock("@/lib/actions/page-data/proyectos-actions", () => ({
  getProjectDeletePreview: vi.fn(async (id: string) => ({ id, name: "Local Espinopapa", taskCount: 3, openTaskCount: 2 })),
  getDeletedProjects: vi.fn(async () => []),
}));
// Custom permission overrides live in localStorage; stub it so the tests use the default matrix.
vi.mock("@/lib/repositories/browser-state-repository", () => ({
  readStorage: vi.fn().mockReturnValue(null),
  writeStorage: vi.fn(),
  removeStorage: vi.fn(),
  readJsonStorage: vi.fn((_key: string, fallback: unknown) => fallback),
}));
vi.mock("@/components/widgets/EtapaBadge", () => ({
  EtapaBadge: ({ etapa }: { etapa: { name: string } }) => <span data-testid="etapa-chip">{etapa.name}</span>,
}));

import type { SessionAccess } from "@/lib/auth/session";
import { deleteProjectAction } from "@/lib/actions/projects-actions";
import { createTestQueryClient } from "@/lib/query/test-utils";
import { useSessionStore } from "@/lib/stores/session-store";

import { ProjectTabs, type ProjectTabsProps, reportHref } from "./ProjectTabs";

const PROJECT: ProjectTabsProps["project"] = {
  id: "p1",
  name: "Local Espinopapa",
  etapa: { id: "w3", key: "construccion", name: "Construcción", sortOrder: 3 },
  projectType: "Local comercial",
  addressCity: "CDMX",
  manager: { id: "s1", name: "Paul Langarica" },
};

const COUNTS = { archivos: 48, clientes: 2 };

function renderTabs(props: Partial<ProjectTabsProps> = {}) {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <ProjectTabs project={PROJECT} active="resumen" counts={COUNTS} canManagePortal={false} {...props} />
    </QueryClientProvider>,
  );
}

/** The tab link whose text starts with `label` (Base UI gives each tab role="tab"). */
function tab(label: string): HTMLAnchorElement | null {
  const nav = screen.getByRole("navigation", { name: "Secciones del proyecto" });
  return (
    Array.from(nav.querySelectorAll("a")).find((a) => a.textContent?.trim().startsWith(label)) ?? null
  );
}

afterEach(() => {
  cleanup();
  useSessionStore.setState({ access: { status: "guest", user: null } });
});

describe("ProjectTabs", () => {
  it("renders the tabs in order with counts, Resumen at the project URL and Ficha last", () => {
    renderTabs({ canManagePortal: true });
    const nav = screen.getByRole("navigation", { name: "Secciones del proyecto" });
    const labels = Array.from(nav.querySelectorAll("a")).map((a) => a.textContent?.trim());
    expect(labels).toEqual(["Resumen", "Cronograma", "Archivos48", "Clientes2", "Ficha"]);
    expect(tab("Resumen")?.getAttribute("href")).toBe("/proyectos/p1");
    expect(tab("Tareas")).toBeNull();
    expect(tab("Ficha")?.getAttribute("href")).toBe("/proyectos/p1/ficha");
  });

  it("hides the Clientes tab without portal.manageAccess", () => {
    renderTabs({ canManagePortal: false });
    expect(tab("Clientes")).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Clientes" })).toBeNull();
  });

  it("hides the Clientes tab even when the session would allow it, if the server said no", () => {
    const user = { id: "s1", name: "Ana", email: "ana@example.test", role: "Administrador", area: null, active: true, access: "Administrador" };
    useSessionStore.setState({ access: { status: "active", user } as unknown as SessionAccess });
    renderTabs({ canManagePortal: false });
    expect(tab("Clientes")).toBeNull();
  });

  it("shows the Clientes tab with its count with portal.manageAccess", () => {
    renderTabs({ canManagePortal: true });
    expect(tab("Clientes")?.getAttribute("href")).toBe("/proyectos/p1/clientes");
  });

  it("marks the active tab", () => {
    renderTabs({ active: "archivos" });
    expect(tab("Archivos")?.getAttribute("aria-current")).toBe("page");
    expect(tab("Resumen")?.getAttribute("aria-current")).toBeNull();
  });

  it("renders the header: back link, name, description and no «Nueva tarea» button", () => {
    useSessionStore.setState({
      access: {
        status: "active",
        user: { id: "s1", name: "Ana", email: "ana@example.test", role: "Administrador", area: null, active: true, access: "Administrador" },
      } as unknown as SessionAccess,
    });
    renderTabs({ project: { ...PROJECT, clientName: "Grupo Espinopapa", endDate: "2027-04-30" } });
    expect(screen.getByRole("heading", { level: 1, name: "Local Espinopapa" })).toBeTruthy();
    const crumbs = screen.getByRole("navigation", { name: "Ruta del proyecto" });
    expect(Array.from(crumbs.querySelectorAll("a")).map((a) => a.textContent)).toEqual(["Proyectos", "En proceso"]);
    expect(crumbs.querySelector('[aria-current="page"]')?.textContent).toBe("Local Espinopapa");
    expect(screen.getByText(/Grupo Espinopapa/).closest("p")?.textContent).toBe("Grupo Espinopapa · Entrega final: 30 abr 2027");
    expect(screen.queryByRole("button", { name: "Nueva tarea" })).toBeNull();
    expect(reportHref("p1")).toBe("/proyectos/p1/cronograma/reporte");
  });

  it("leaves out missing description parts", () => {
    renderTabs({ project: { id: "p1", name: "Sin datos", etapa: null } });
    expect(screen.queryByText(/Entrega final/)).toBeNull();
  });

  it("links back to /proyectos and renders no style switch", () => {
    window.history.replaceState(null, "", "/proyectos/p1?estilo=visual");
    renderTabs();
    expect(screen.getByRole("link", { name: "Proyectos" }).getAttribute("href")).toBe("/proyectos");
    expect(screen.queryByRole("radiogroup", { name: /estilo/i })).toBeNull();
    window.history.replaceState(null, "", "/");
  });

  it("sends the breadcrumb section link to the section of the project and dots the status badge", () => {
    renderTabs({ project: { ...PROJECT, status: "completado" } });
    const crumbs = screen.getByRole("navigation", { name: "Ruta del proyecto" });
    const section = Array.from(crumbs.querySelectorAll("a")).find((a) => a.textContent === "Terminados");
    expect(section?.getAttribute("href")).toBe("/proyectos?seccion=terminados");
    expect(screen.getByText("Terminado").querySelector('span[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByRole("link", { name: "Volver a proyectos" }).getAttribute("href")).toBe("/proyectos?seccion=terminados");
  });

  describe("Eliminar proyecto (#1050)", () => {
    const signIn = (access: string) =>
      useSessionStore.setState({
        access: {
          status: "active",
          user: { id: "s1", name: "Ana", email: "ana@example.test", role: access, area: null, active: true, access },
        } as unknown as SessionAccess,
      });

    it("is not offered without canDeleteProject", () => {
      signIn("Colaborador");
      renderTabs();
      act(() => screen.getByRole("button", { name: "Más opciones" }).click());
      expect(screen.queryByRole("menuitem", { name: "Eliminar proyecto" })).toBeNull();
    });

    it("asks for the name when the project has open tasks, then deletes and goes back to Proyectos", async () => {
      signIn("Administrador");
      renderTabs();
      act(() => screen.getByRole("button", { name: "Más opciones" }).click());
      act(() => screen.getByRole("menuitem", { name: "Eliminar proyecto" }).click());
      const dialog = await screen.findByRole("alertdialog");
      expect(dialog.textContent).toContain("¿Eliminar «Local Espinopapa»?");
      await waitFor(() =>
        expect(dialog.textContent).toContain(
          "Se eliminan también sus 3 tareas y se quita el acceso al portal de sus clientes.",
        ),
      );
      expect(dialog.textContent).toContain("La carpeta de Drive no se borra.");
      const confirm = screen.getByRole("button", { name: "Eliminar" }) as HTMLButtonElement;
      expect(confirm.disabled).toBe(true);
      fireEvent.change(screen.getByRole("textbox", { name: "Nombre del proyecto" }), {
        target: { value: "local espinopapa" },
      });
      expect(confirm.disabled).toBe(false);
      act(() => confirm.click());
      await waitFor(() => expect(deleteProjectAction).toHaveBeenCalledWith("p1"));
      await waitFor(() => expect(router.push).toHaveBeenCalledWith("/proyectos"));
    });
  });
});
