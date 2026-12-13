// @vitest-environment happy-dom
/**
 * The one projects list: the En proceso table, its filters and its ⋯ menu
 * ("Eliminar proyecto" only with `canDeleteProject`).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";

const nav = vi.hoisted(() => ({ params: new URLSearchParams(), replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: nav.replace, refresh: vi.fn() }),
  usePathname: () => "/proyectos",
  useSearchParams: () => nav.params,
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }) }));
vi.mock("@/lib/actions/projects-actions", () => ({
  setProjectCurrentEtapaAction: vi.fn(),
  updateProjectAction: vi.fn(),
  setProjectStatusAction: vi.fn(),
  archiveProjectAction: vi.fn(),
  deleteProjectAction: vi.fn(),
  restoreProjectAction: vi.fn(),
}));
vi.mock("@/lib/actions/page-data/proyectos-actions", () => ({
  getProyectosPageData: vi.fn(() => new Promise(() => {})),
  getProjectDeletePreview: vi.fn(() => new Promise(() => {})),
  getDeletedProjects: vi.fn(async () => []),
}));
vi.mock("@/lib/etapas/compat", () => {
  const slots: Record<string, 1 | 2 | 3> = { presale: 1, diseno: 2, construccion: 3 };
  return {
    canSeeAdminData: () => false,
    listEtapas: async () => [],
    etapaLabel: (key: string) => key,
    etapaColorSlot: (key: string) => slots[key] ?? null,
    etapaColorVar: (key: string) => (slots[key] ? `var(--chart-${slots[key]})` : "var(--muted-foreground)"),
    phaseLabel: () => null,
  };
});

import type { SessionAccess } from "@/lib/auth/session";
import type { ProyectosPageData } from "@/lib/loaders/proyectos";
import { qk } from "@/lib/query/keys";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import { useSessionStore } from "@/lib/stores/session-store";

import { ProjectsListView } from "./ProjectsListView";
import { PORTFOLIO, PROJECTS, portfolioPageData } from "./projects-portfolio.fixtures";

function signIn(access: string) {
  useSessionStore.setState({
    access: {
      status: "active",
      user: { id: "s1", name: "Ana", email: "ana@example.test", role: access, area: null, active: true, access },
    } as unknown as SessionAccess,
  });
}

function renderList(patch: Partial<ProyectosPageData> = {}, onNewProject: () => void = vi.fn()) {
  const client = createTestQueryClient();
  client.setQueryData(qk.proyectos.list(), portfolioPageData({ portfolio: PORTFOLIO, ...patch }));
  return renderWithQueryClient(<ProjectsListView section="en_proceso" onNewProject={onNewProject} />, { client });
}

beforeAll(() => {
  Element.prototype.scrollIntoView ??= () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

let replaceState: MockInstance<History["replaceState"]>;

beforeEach(() => {
  nav.params = new URLSearchParams();
  nav.replace.mockReset();
  replaceState = vi.spyOn(window.history, "replaceState");
});

afterEach(() => {
  cleanup();
  replaceState.mockRestore();
  useSessionStore.setState({ access: { status: "guest", user: null } });
});

describe("ProjectsListView · En proceso", () => {
  it("shows one row per listed project with the single table's cells", () => {
    renderList({
      projects: PROJECTS.map((p, i) =>
        i === 0
          ? { ...p, endDate: "2026-12-20", supportTeam: { members: [{ id: "s3", name: "Marta Ruiz" }], count: 3 } }
          : p,
      ),
    });
    const table = screen.getByRole("table", { name: "Proyectos en proceso" });
    // Casa Lomas and Depto Andares are listed; the archived one is not.
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).getByRole("link", { name: "Casa Lomas" }).getAttribute("href")).toBe("/proyectos/p-lomas");
    expect(within(table).getByRole("progressbar", { name: "Avance de Casa Lomas" })).toBeTruthy();
    expect(within(table).getByText("Diseño")).toBeTruthy();
    expect(within(table).getAllByText("Ana López").length).toBeGreaterThan(0);
    expect(within(table).getByText("20 dic 2026")).toBeTruthy();
    expect(within(table).getByText("+2")).toBeTruthy();
    expect(within(table).queryByText("Casa Antigua")).toBeNull();
  });

  it("has no Estilo markup branches: the same table in every style", () => {
    const { container } = renderList();
    expect(container.querySelectorAll('[data-slot="project-table"]')).toHaveLength(1);
  });

  it("an etapa chip filters the rows and writes the URL", () => {
    renderList();
    fireEvent.click(screen.getByRole("button", { name: /Diseño/ }));
    expect(replaceState).toHaveBeenCalledWith(null, "", "/proyectos?etapa=diseno");
    expect(nav.replace).not.toHaveBeenCalled();
    const table = screen.getByRole("table", { name: "Proyectos en proceso" });
    expect(within(table).queryByText("Depto Andares")).toBeNull();
    expect(within(table).getByText("Casa Lomas")).toBeTruthy();
  });

  it("shows the no-match state with a way out", () => {
    nav.params = new URLSearchParams("q=zzz");
    renderList();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("Ningún proyecto coincide con los filtros.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(replaceState).toHaveBeenCalledWith(null, "", "/proyectos");
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("with no projects it offers the first one to who can create", () => {
    const onNewProject = vi.fn();
    renderList({ projects: [], portfolio: [] }, onNewProject);
    expect(screen.getByText("Aún no hay proyectos")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Nuevo proyecto" }));
    expect(onNewProject).toHaveBeenCalledTimes(1);
  });

  it("offers Eliminar proyecto with canDeleteProject and opens the confirmation", async () => {
    signIn("Dirección");
    renderList();
    const [trigger] = screen.getAllByRole("button", { name: "Acciones de «Casa Lomas»" });
    act(() => trigger.click());
    act(() => screen.getByRole("menuitem", { name: "Eliminar proyecto" }).click());
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("¿Eliminar «Casa Lomas»?");
  });

  it("has no menu without canDeleteProject", () => {
    signIn("Colaborador");
    renderList();
    expect(screen.queryByRole("button", { name: "Acciones de «Casa Lomas»" })).toBeNull();
  });
});
