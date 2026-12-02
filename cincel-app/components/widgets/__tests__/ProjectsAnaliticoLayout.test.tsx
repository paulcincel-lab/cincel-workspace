// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

const nav = vi.hoisted(() => ({ params: new URLSearchParams(), replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: nav.replace, refresh: vi.fn() }),
  usePathname: () => "/proyectos",
  useSearchParams: () => nav.params,
}));
// A refetch after a save (invalidation) stays in flight, so the cache keeps what the test wrote.
vi.mock("@/lib/actions/page-data/proyectos-actions", () => ({ getProyectosPageData: vi.fn(() => new Promise(() => {})) }));
const actions = vi.hoisted(() => ({
  setProjectCurrentEtapaAction: vi.fn(),
  updateProjectAction: vi.fn(),
  fetchCatalogStaff: vi.fn(),
}));
vi.mock("@/lib/actions/projects-actions", () => ({
  setProjectCurrentEtapaAction: actions.setProjectCurrentEtapaAction,
  updateProjectAction: actions.updateProjectAction,
}));
vi.mock("@/lib/actions/tasks-actions", () => ({}));
// A project's tasks come seeded in the cache; a refetch stays in flight.
const tareas = vi.hoisted(() => ({
  getTareasListPage: vi.fn(() => new Promise(() => {})),
  getTareasListFirstPages: vi.fn(async (input: { lists: unknown[] }) =>
    input.lists.map(() => ({ rows: [], nextCursor: null, total: 0 })),
  ),
}));
vi.mock("@/lib/actions/page-data/tareas-actions", () => ({
  getTareasListPage: tareas.getTareasListPage,
  getTareasListFirstPages: tareas.getTareasListFirstPages,
}));
vi.mock("@/lib/actions/page-data/catalog-actions", () => ({ fetchCatalogStaff: actions.fetchCatalogStaff }));
const toasts = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast: toasts }));
vi.mock("@/lib/actions/preferences-actions", () => ({ updateMyPreferencesAction: vi.fn(async () => ({})) }));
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

import { projectOpenTasksFilters } from "@/components/proyectos/projects-portfolio-data";
import { PORTFOLIO, portfolioPageData } from "@/components/proyectos/projects-portfolio.fixtures";
import { analiticoTaskRow } from "@/components/tareas/fixtures/analitico-summary";
import { EXTRA_ANALITICO_COLUMNS, useProyectosColumns } from "@/lib/stores/proyectos-columns-store";
import { PROYECTOS_PAGE_DESCRIPTION } from "@/lib/proyectos-v2/sections";
import { StyleProvider } from "@/components/shell/StyleProvider";
import { ProjectsAnaliticoLayout } from "@/components/widgets/ProjectsAnaliticoLayout";
import type { ProyectosPageData } from "@/lib/loaders/proyectos";
import { qk } from "@/lib/query/keys";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";

const LOMAS_REF = { id: "p-lomas", name: "Casa Lomas", clientName: null };
/** Casa Lomas's open tasks as the server pages them: by due date (#1051, `orderBy: "vence"`). */
const LOMAS_TASKS = [
  analiticoTaskRow({ id: "t-soon", title: "Contrato", project: LOMAS_REF, projectId: "p-lomas", commitmentDate: "2026-11-01" }),
  analiticoTaskRow({ id: "t-late", title: "Planos", project: LOMAS_REF, projectId: "p-lomas", commitmentDate: "2026-11-20" }),
];

function renderLayout(patch: Partial<ProyectosPageData> = {}, onNewProject?: () => void) {
  const client = createTestQueryClient();
  client.setQueryData(qk.proyectos.list(), portfolioPageData({ portfolio: PORTFOLIO, ...patch }));
  client.setQueryData(qk.tareas.list(projectOpenTasksFilters("p-lomas")), {
    pages: [{ rows: LOMAS_TASKS, nextCursor: null, total: LOMAS_TASKS.length }],
    pageParams: [null],
  });
  return renderWithQueryClient(
    <StyleProvider style="analitico" scope="staff">
      <ProjectsAnaliticoLayout onNewProject={onNewProject} />
    </StyleProvider>,
    { client },
  );
}

function projectLinks(container: HTMLElement): string[] {
  return [...container.querySelectorAll<HTMLAnchorElement>('a[href^="/proyectos/"]')].map((a) => a.getAttribute("href")!);
}

/** The Etapa filter chips (the summary bar's legend has buttons with the same names). */
function etapaChips(): HTMLElement {
  return screen.getByRole("group", { name: "Filtros" });
}

/** The Mostrar select: opens it and picks `option`. */
async function chooseMostrar(option: RegExp): Promise<void> {
  fireEvent.click(screen.getByRole("combobox", { name: "Mostrar" }));
  const item = await screen.findByRole("option", { name: option });
  fireEvent.pointerDown(item, { pointerType: "mouse" });
  fireEvent.click(item);
}

/** A project row's expand toggle. */
function projectToggle(name: string): HTMLElement {
  return screen.getByRole("button", { name: `Tareas de «${name}»` });
}

beforeAll(() => {
  Element.prototype.scrollIntoView ??= () => {};
});

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  nav.params = new URLSearchParams();
  nav.replace.mockReset();
});

describe("ProjectsAnaliticoLayout", () => {
  // The slide's table opens on its own columns; today's analytic ones sit behind "Columnas".
  beforeEach(() => {
    useProyectosColumns.setState({ shown: [...EXTRA_ANALITICO_COLUMNS] });
  });

  it("renders the header, KPIs, the etapa card and the grouped rows", () => {
    const { container } = renderLayout();
    expect(screen.getByText(PROYECTOS_PAGE_DESCRIPTION)).toBeTruthy();
    expect(screen.getByText("PROYECTOS ACTIVOS")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Proyectos por etapa" })).toBeTruthy();
    // Two active projects; the paused one only with Incluir pausados.
    expect(projectLinks(container).sort()).toEqual(["/proyectos/p-andares", "/proyectos/p-lomas"]);
    expect(screen.getByText("Heat: % vencidas > 45 % ámbar, > 60 % rojo · Desv. plan ≤ −5 ámbar, ≤ −8 rojo.")).toBeTruthy();
  });

  it("filters write the URL with router.replace", async () => {
    const { container } = renderLayout();

    await chooseMostrar(/Con vencidas/);
    vi.useFakeTimers();
    expect(nav.replace).toHaveBeenLastCalledWith("/proyectos?mostrar=vencidas", { scroll: false });
    expect(projectLinks(container)).toEqual(["/proyectos/p-lomas"]);

    fireEvent.click(within(etapaChips()).getByRole("button", { name: /^Diseño/, pressed: false }));
    expect(nav.replace).toHaveBeenLastCalledWith("/proyectos?mostrar=vencidas&etapa=diseno", { scroll: false });
    expect(within(etapaChips()).getByRole("button", { name: /^Diseño/, pressed: true })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Incluir pausados/ }));
    expect(nav.replace).toHaveBeenLastCalledWith("/proyectos?mostrar=vencidas&etapa=diseno&pausados=1", { scroll: false });

    // The search waits for the debounce.
    const calls = nav.replace.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Buscar proyecto"), { target: { value: "lomas" } });
    expect(nav.replace.mock.calls.length).toBe(calls);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(nav.replace).toHaveBeenLastCalledWith("/proyectos?mostrar=vencidas&etapa=diseno&pausados=1&q=lomas", { scroll: false });
    expect(nav.replace.mock.calls.every(([, opts]) => opts?.scroll === false)).toBe(true);
  });

  it("restores the filters from the URL and ignores unknown values", () => {
    nav.params = new URLSearchParams("mostrar=nada&etapa=presale,inventado&mios=1");
    const { container } = renderLayout();
    expect(screen.getByRole("combobox", { name: "Mostrar" }).textContent).toMatch(/Todos/);
    expect(within(etapaChips()).getByRole("button", { name: /^Presale/, pressed: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Solo míos/, pressed: true })).toBeTruthy();
    expect(projectLinks(container)).toEqual(["/proyectos/p-andares"]);
  });

  it("a project row expands into its open tasks, by due date, with Ver todas en el proyecto", async () => {
    const { container } = renderLayout();
    expect(projectToggle("Casa Lomas").getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector('[data-slot="project-tasks"]')).toBeNull();

    fireEvent.click(projectToggle("Casa Lomas"));
    expect(projectToggle("Casa Lomas").getAttribute("aria-expanded")).toBe("true");
    const detail = container.querySelector<HTMLElement>('[data-slot="project-tasks"][data-project="p-lomas"]')!;
    expect(detail).toBeTruthy();
    // The Tareas columns without Etapa.
    const nested = within(detail).getByRole("grid");
    const headers = within(nested).getAllByRole("columnheader").map((th) => th.textContent?.trim());
    expect(headers).toContain("Tarea");
    expect(headers).toContain("Días de retraso");
    expect(headers).not.toContain("Etapa");
    await waitFor(() =>
      expect([...nested.querySelectorAll<HTMLElement>('[data-slot="leaf-row"]')].map((tr) => tr.dataset.rowId)).toEqual(["t-soon", "t-late"]),
    );
    expect(within(detail).getByRole("link", { name: "Ver todas en el proyecto" }).getAttribute("href")).toBe("/proyectos/p-lomas/tareas");
    // The outer grid does not reach into the nested table.
    expect(document.querySelector('td[data-cell-row="p-lomas"][data-cell-column="etapa"]')?.closest("[data-row-detail]")).toBeNull();

    fireEvent.click(projectToggle("Casa Lomas"));
    expect(container.querySelector('[data-slot="project-tasks"]')).toBeNull();
  });

  it("Expandir todo and Contraer todo act on the projects", async () => {
    renderLayout();
    const states = () => ["Casa Lomas", "Depto Andares"].map((name) => projectToggle(name).getAttribute("aria-expanded"));
    expect(states()).toEqual(["false", "false"]);
    tareas.getTareasListPage.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Expandir todo" }));
    await waitFor(() => expect(states()).toEqual(["true", "true"]));
    // One request seeds every project not cached yet (#1051); no row loads its own page.
    expect(tareas.getTareasListFirstPages).toHaveBeenCalledTimes(1);
    const lists = (tareas.getTareasListFirstPages.mock.calls[0] as unknown as [{ lists: { proyecto: string }[] }])[0].lists;
    expect(lists.map((f) => f.proyecto)).not.toContain("p-lomas");
    expect(tareas.getTareasListPage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Contraer todo" }));
    expect(states()).toEqual(["false", "false"]);
    expect(screen.queryByRole("navigation", { name: "Ir a etapa" })).toBeNull();
  });

  it("an etapa segment of the summary bar filters by that etapa", () => {
    const { container } = renderLayout();
    const legend = screen.getByRole("list", { name: "Filtrar por etapa" });
    const diseno = within(legend).getByRole("button", { name: /Diseño/ });
    expect(diseno.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(diseno);
    expect(nav.replace).toHaveBeenLastCalledWith("/proyectos?etapa=diseno", { scroll: false });
    expect(projectLinks(container)).toEqual(["/proyectos/p-lomas"]);
    expect(within(legend).getByRole("button", { name: /Diseño/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("sorting a numeric column sets aria-sort", () => {
    renderLayout();
    const header = () => screen.getAllByRole("columnheader").find((th) => th.textContent?.includes("Abiertas"))!;
    expect(header().getAttribute("aria-sort")).toBe("none");

    fireEvent.click(within(header()).getByRole("button"));
    expect(header().getAttribute("aria-sort")).toBe("descending");

    fireEvent.click(within(header()).getByRole("button"));
    expect(header().getAttribute("aria-sort")).toBe("ascending");

    // Proyecto sorts by name, A→Z first.
    const proyecto = () => screen.getAllByRole("columnheader").find((th) => th.textContent?.startsWith("Proyecto"))!;
    fireEvent.click(within(proyecto()).getByRole("button"));
    expect(proyecto().getAttribute("aria-sort")).toBe("ascending");
    fireEvent.click(within(proyecto()).getByRole("button"));
    expect(proyecto().getAttribute("aria-sort")).toBe("descending");
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href")).filter((h) => h?.match(/^\/proyectos\/p-/))).toEqual([
      "/proyectos/p-andares",
      "/proyectos/p-lomas",
    ]);
  });

  it("no-match row and Quitar filtros", async () => {
    const { container } = renderLayout();
    await chooseMostrar(/Atrasados vs plan/);
    fireEvent.click(within(etapaChips()).getByRole("button", { name: /^Presale/, pressed: false }));
    expect(screen.getByText("Ningún proyecto coincide con los filtros.")).toBeTruthy();
    expect(projectLinks(container)).toEqual([]);
    // KPIs follow the visible rows.
    expect(screen.getByText("PROYECTOS ACTIVOS").parentElement?.textContent).toContain("0");

    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    // Every filter param goes.
    expect(nav.replace).toHaveBeenLastCalledWith("/proyectos", { scroll: false });
    expect(projectLinks(container).sort()).toEqual(["/proyectos/p-andares", "/proyectos/p-lomas"]);
  });

  it("shows the budget column and its legend only for admins", () => {
    const { container } = renderLayout({ canSeeAdminData: true });
    const budget = screen.getAllByRole("columnheader").find((th) => th.textContent?.includes("Presup. ejercido"))!;
    expect(within(budget).getByText("ADMIN")).toBeTruthy();
    expect(container.querySelector('tfoot td[data-column="budgetSpentPct"]')?.textContent).toMatch(/%|—/);
    expect(screen.getByText(/La columna de presupuesto solo la ven administradores\./)).toBeTruthy();
    cleanup();
    renderLayout({ canSeeAdminData: false });
    expect(screen.getAllByRole("columnheader").some((th) => th.textContent?.includes("Presup. ejercido"))).toBe(false);
    expect(screen.queryByText(/La columna de presupuesto/)).toBeNull();
    expect(screen.queryByText("ADMIN")).toBeNull();
    expect(document.querySelector('tfoot td[data-column="budgetSpentPct"]')).toBeNull();
  });

  it("one table: one row per project, no etapa group rows, the totals in its tfoot", () => {
    const { container } = renderLayout();
    const tables = container.querySelectorAll("table");
    expect(tables.length).toBe(1);
    const table = tables[0]!;
    expect(table.querySelector("caption")?.textContent).toBe("Portafolio de proyectos");
    expect(table.querySelector('[data-slot="child-group"]')).toBeNull();
    expect([...table.querySelectorAll<HTMLElement>('[data-slot="leaf-row"]')].map((tr) => tr.dataset.rowId)).toEqual(["p-lomas", "p-andares"]);
    const footer = table.querySelector("tfoot");
    expect(footer?.querySelector('td[data-column="name"]')?.textContent).toBe("Total · 2 proyectos");
    expect(footer?.querySelector('td[data-column="real"]')?.textContent).toMatch(/% prom\.$/);
    expect(container.querySelector('[data-slot="grouped-table-totals"]')).toBeNull();
  });

  it("empty database: EmptyState with Nuevo proyecto, no KPIs and no table", () => {
    const onNew = vi.fn();
    const { container } = renderLayout({ projects: [], portfolio: [] }, onNew);
    expect(screen.getByText("Aún no hay proyectos")).toBeTruthy();
    expect(screen.queryByText("PROYECTOS ACTIVOS")).toBeNull();
    expect(container.querySelector("table")).toBeNull();
    const buttons = screen.getAllByRole("button", { name: /Nuevo proyecto/ });
    fireEvent.click(buttons[buttons.length - 1]!);
    expect(onNew).toHaveBeenCalled();
  });

  describe("editable cells", () => {
    /** The cell of `column` in the row of project `id`. */
    function cell(id: string, column: string): HTMLElement {
      return document.querySelector<HTMLElement>(`td[data-cell-row="${id}"][data-cell-column="${column}"]`)!;
    }

    it("shows Etapa actual and Responsable after Proyecto; calculated columns stay inert", () => {
      renderLayout();
      const headers = screen.getAllByRole("columnheader").map((th) => th.textContent ?? "");
      expect(headers.slice(0, 3).map((h) => h.trim())).toEqual(["Proyecto", "Etapa actual", "Responsable"]);
      expect(cell("p-lomas", "etapa").textContent).toBe("Diseño");
      expect(cell("p-lomas", "manager").textContent).toBe("Ana López");
      expect(cell("p-lomas", "etapa").dataset.cellState).toBe("editable");
      for (const column of ["real", "deviation", "open", "overdue", "overduePct", "avgDelayDays", "nextDelivery"]) {
        expect(cell("p-lomas", column).dataset.cellState).toBe("inert");
      }
    });

    it("locks the project cells for a viewer who can't change them", () => {
      renderLayout({ canChangeProjectStage: false, canEditProjectGeneral: false });
      expect(cell("p-lomas", "etapa").dataset.cellState).toBe("locked");
      expect(cell("p-lomas", "manager").dataset.cellState).toBe("locked");
      // Rest state is the same text.
      expect(cell("p-lomas", "etapa").textContent).toBe("Diseño");
    });

    it("changing Etapa actual updates the row at once and saves through setProjectCurrentEtapaAction", async () => {
      let resolve!: (value: unknown) => void;
      actions.setProjectCurrentEtapaAction.mockReturnValue(new Promise((r) => (resolve = r)));
      renderLayout();
      fireEvent.click(cell("p-lomas", "etapa"));
      // The project's started etapas.
      await waitFor(() => expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Presale", "Diseño"]));
      fireEvent.click(screen.getByRole("option", { name: "Presale" }));

      await waitFor(() => expect(actions.setProjectCurrentEtapaAction).toHaveBeenCalledWith("p-lomas", "w1"));
      // Optimistic: the cell reads Presale before the server answers; the row stays a row.
      await waitFor(() => expect(cell("p-lomas", "etapa").textContent).toBe("Presale"));
      await act(async () => resolve({ ok: true, data: {} }));
      expect(toasts).toHaveBeenCalledWith("Etapa actual guardado.", expect.anything());
    });

    it("a refused etapa change puts the row back", async () => {
      actions.setProjectCurrentEtapaAction.mockResolvedValue({ ok: false, error: "FORBIDDEN" });
      renderLayout();
      fireEvent.click(cell("p-lomas", "etapa"));
      fireEvent.click(await screen.findByRole("option", { name: "Presale" }));
      await waitFor(() => expect(toasts.error).toHaveBeenCalled());
      expect(cell("p-lomas", "etapa").textContent).toBe("Diseño");
    });

    it("Responsable saves the manager through updateProjectAction", async () => {
      actions.updateProjectAction.mockResolvedValue({ ok: true, data: {} });
      actions.fetchCatalogStaff.mockResolvedValue([
        { id: "s1", name: "Ana López" },
        { id: "s9", name: "Bruno Díaz" },
      ]);
      renderLayout({ canEditProjectGeneral: true });
      await waitFor(() => expect(actions.fetchCatalogStaff).toHaveBeenCalled());
      fireEvent.click(cell("p-andares", "manager"));
      fireEvent.click(await screen.findByRole("option", { name: /Bruno Díaz/ }));
      await waitFor(() => expect(actions.updateProjectAction).toHaveBeenCalledWith("p-andares", { managerId: "s9" }));
      await waitFor(() => expect(cell("p-andares", "manager").textContent).toBe("Bruno Díaz"));
    });
  });
});
