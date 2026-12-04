// @vitest-environment happy-dom
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/proyectos",
  useSearchParams: () => nav.params,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/actions/projects-actions", () => ({
  updateProjectAction: vi.fn(),
  setProjectCurrentEtapaAction: vi.fn(),
  setProjectStatusAction: vi.fn(),
  archiveProjectAction: vi.fn(),
  deleteProjectAction: vi.fn(),
  restoreProjectAction: vi.fn(),
}));
vi.mock("@/lib/actions/page-data/proyectos-actions", () => ({
  getProyectosPageData: vi.fn(),
  getProjectDeletePreview: vi.fn(() => new Promise(() => {})),
  getDeletedProjects: vi.fn(async () => []),
}));
vi.mock("@/lib/actions/page-data/catalog-actions", () => ({
  fetchCatalogContacts: vi.fn(async () => [{ id: "c1", name: "Familia Gómez", type: "cliente" }]),
  fetchCatalogStaff: vi.fn(async () => [{ id: "s1", name: "Ana López" }]),
  fetchCatalogAssignableStaff: vi.fn(),
  fetchCatalogProjectOptions: vi.fn(),
  fetchCatalogProjectSpaces: vi.fn(),
  fetchCatalogTaskStatuses: vi.fn(),
  fetchCatalogWorkflows: vi.fn(),
}));
vi.mock("@/lib/actions/preferences-actions", () => ({ updateMyPreferencesAction: vi.fn(async () => ({})) }));
vi.mock("@/lib/etapas/compat", () => {
  const slots: Record<string, 1 | 2 | 3> = { presale: 1, diseno: 2, construccion: 3 };
  const labels: Record<string, string> = { presale: "Presale", diseno: "Diseño", construccion: "Construcción" };
  return {
    canSeeAdminData: () => false,
    listEtapas: async () => [],
    etapaLabel: (key: string) => labels[key] ?? key,
    etapaColorSlot: (key: string) => slots[key] ?? null,
    etapaColorVar: (key: string) => (slots[key] ? `var(--chart-${slots[key]})` : "var(--muted-foreground)"),
    phaseLabel: () => null,
  };
});

import type { ReactElement } from "react";

import type { ProyectosPageData } from "@/lib/loaders/proyectos";
import { qk } from "@/lib/query/keys";
import type { TerminadosPageData } from "@/lib/types/proyectos-v2";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import { THEME_IDS } from "@/lib/ui/themes";

import { ProjectsPortfolio } from "./ProjectsPortfolio";
import { PORTFOLIO, PROJECTS, portfolioPageData } from "./projects-portfolio.fixtures";

const TERMINADOS: TerminadosPageData = {
  rows: [
    {
      id: "p-cerrado",
      name: "Casa Antigua",
      status: "completado",
      closedAt: "2026-10-12",
      endDate: "2026-10-12",
      finalProgress: 100,
      coverUrl: null,
      managerId: "s1",
      managerName: "Ana López",
      clientName: "Familia Soto",
      projectKind: "residencial",
      finalProgressPct: 100,
      deliveredOnTime: true,
    },
  ],
  kpis: { total: 1, thisYear: 1, onTime: 1, late: 0 },
  nextCursor: null,
};

/** Renders `ui` over a seeded `qk.proyectos.list()` (and admin catalogs), as the page's hydration leaves it. */
function renderSeeded(ui: ReactElement, patch: Partial<ProyectosPageData> = {}) {
  const client = createTestQueryClient();
  client.setQueryData(qk.proyectos.list(), portfolioPageData({ portfolio: PORTFOLIO, ...patch }));
  // The section tabs, tiles and trend above the layouts read their own queries.
  client.setQueryData(qk.proyectos.counts(), { prospectos: 0, en_proceso: 2, terminados: 1, en_pausa: 0, total: 3 });
  client.setQueryData(qk.proyectos.trend(), {
    unit: "pct",
    total: 42,
    changePct: 3.5,
    points: [
      { on: "2026-10-31", value: 38 },
      { on: "2026-11-30", value: 42 },
    ],
    from: "2026-10-31",
    to: "2026-11-30",
  });
  client.setQueryData(qk.proyectos.terminados({ q: "", responsable: null, incluirCancelados: false }), TERMINADOS);
  client.setQueryData(qk.catalog.contacts("cliente"), [{ id: "c1", name: "Familia Gómez", type: "cliente" }]);
  client.setQueryData(qk.catalog.staff(), [{ id: "s1", name: "Ana López" }]);
  return renderWithQueryClient(ui, { client });
}

const MODES = ["light", "dark"] as const;

async function seriousViolations(container: HTMLElement) {
  // Color contrast needs real layout and rendering, which happy-dom doesn't provide;
  // the token pairs are covered by `checkContrast` in lib/ui/contrast.ts.
  const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  return results.violations
    .filter((v) => v.impact === "critical" || v.impact === "serious")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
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
  nav.params = new URLSearchParams();
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("data-theme-id");
  document.documentElement.classList.remove("dark");
});

function setTheme(theme: string, mode: "light" | "dark") {
  document.documentElement.setAttribute("data-theme-id", theme);
  document.documentElement.setAttribute("data-theme", mode);
  document.documentElement.classList.toggle("dark", mode === "dark");
}

/** The list with a support team and a delivery date on the first project, so every cell renders. */
const WITH_TEAM: Partial<ProyectosPageData> = {
  projects: PROJECTS.map((p, i) =>
    i === 0
      ? {
          ...p,
          endDate: "2026-12-20",
          coverUrl: "/api/proyectos/p-lomas/cover",
          supportTeam: {
            members: [
              { id: "s3", name: "Marta Ruiz" },
              { id: "s4", name: "Pedro Sola" },
            ],
            count: 6,
          },
        }
      : p,
  ),
};

describe("Proyectos list accessibility", () => {
  for (const theme of THEME_IDS) {
    for (const mode of MODES) {
      it(`has no serious axe violations in ${theme} / ${mode}`, async () => {
        setTheme(theme, mode);
        const { container } = renderSeeded(<ProjectsPortfolio />, WITH_TEAM);
        expect(await seriousViolations(container)).toEqual([]);
      });
    }

    it(`has no serious axe violations in ${theme} for the empty state`, async () => {
      setTheme(theme, "light");
      const { container } = renderSeeded(<ProjectsPortfolio />, { projects: [], portfolio: [] });
      expect(await seriousViolations(container)).toEqual([]);
    });

    it(`has no serious axe violations in ${theme} for Terminados`, async () => {
      setTheme(theme, "light");
      nav.params = new URLSearchParams("seccion=terminados");
      const { container } = renderSeeded(<ProjectsPortfolio />);
      expect(await seriousViolations(container)).toEqual([]);
    });
  }

  for (const mode of MODES) {
    it(`filters, pressed chips and the no-match state are axe clean in ${mode}`, async () => {
      setTheme("azul", mode);
      nav.params = new URLSearchParams("etapa=diseno&mostrar=vencidas&pausados=1");
      const filtered = renderSeeded(<ProjectsPortfolio />, WITH_TEAM);
      expect(await seriousViolations(filtered.container)).toEqual([]);
      fireEvent.change(screen.getByLabelText("Buscar proyecto"), { target: { value: "zzz" } });
      expect(await seriousViolations(filtered.container)).toEqual([]);
    });
  }

  it("the table has a caption, scoped headers and the En proceso columns", () => {
    const { container } = renderSeeded(<ProjectsPortfolio />, WITH_TEAM);
    const table = container.querySelector("table")!;
    expect(table.querySelector("caption")?.textContent).toBe("Proyectos en proceso");
    const headers = [...table.querySelectorAll("thead th")];
    for (const th of headers) expect(th.getAttribute("scope")).toBe("col");
    expect(headers.map((th) => th.textContent)).toEqual([
      "Proyecto",
      "Etapa",
      "Avance",
      "Tareas",
      "Responsable",
      "Equipo de apoyo",
      "Entrega",
      "Acciones",
    ]);
    expect(within(table).getByRole("link", { name: "Casa Lomas" }).getAttribute("href")).toBe("/proyectos/p-lomas");
    expect(within(table).getByRole("progressbar", { name: "Avance de Casa Lomas" })).toBeTruthy();
    expect(within(table).getByRole("group", { name: "Marta Ruiz, Pedro Sola" })).toBeTruthy();
    expect(within(table).getByText("+4")).toBeTruthy();
  });

  it("has no Estilo switch", () => {
    renderSeeded(<ProjectsPortfolio />);
    expect(screen.queryByRole("radiogroup", { name: /estilo/i })).toBeNull();
  });
});
