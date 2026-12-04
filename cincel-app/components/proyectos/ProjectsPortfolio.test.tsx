// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

const nav = vi.hoisted(() => ({
  params: new URLSearchParams(),
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, refresh: vi.fn() }),
  usePathname: () => "/proyectos",
  useSearchParams: () => nav.params,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// The section tabs, Terminados and Prospectos have their own tests.
vi.mock("./ProjectsSections", () => ({ ProjectsSections: () => null }));
vi.mock("./ProspectosSection", () => ({ ProspectosSection: () => <div data-testid="section-prospectos" /> }));
// The page prefetches `qk.proyectos.list()`; a client call here would be a bug.
const pageData = vi.hoisted(() => ({ getProyectosPageData: vi.fn() }));
vi.mock("@/lib/actions/page-data/proyectos-actions", () => pageData);
const catalog = vi.hoisted(() => ({
  fetchCatalogContacts: vi.fn(async () => [{ id: "c1", name: "Familia Gómez", type: "cliente" }]),
  fetchCatalogStaff: vi.fn(async () => [{ id: "s1", name: "Ana López" }]),
}));
vi.mock("@/lib/actions/page-data/catalog-actions", () => ({
  ...catalog,
  fetchCatalogAssignableStaff: vi.fn(),
  fetchCatalogProjectOptions: vi.fn(),
  fetchCatalogProjectSpaces: vi.fn(),
  fetchCatalogTaskStatuses: vi.fn(),
  fetchCatalogWorkflows: vi.fn(),
}));
vi.mock("@/lib/etapas/compat", () => ({
  etapaColorVar: (key: string) => `var(--chart-${key === "presale" ? 1 : key === "diseno" ? 2 : 3})`,
}));

// The list has its own tests; here it only shows which section was picked and hands over its "Nuevo proyecto" callback.
const list = vi.hoisted(() => ({ onNewProject: null as (() => void) | null }));
vi.mock("./ProjectsListView", () => ({
  ProjectsListView: (props: { section: string; onNewProject(): void }) => {
    list.onNewProject = props.onNewProject;
    return <div data-testid={`list-${props.section}`} />;
  },
}));

import type { ProyectosPageData } from "@/lib/loaders/proyectos";
import { qk } from "@/lib/query/keys";
import { proyectosPageOptions } from "@/lib/query/options/proyectos";
import { prefetch } from "@/lib/query/server";
import { createTestQueryClient, hydrationRoundtrip, renderWithQueryClient } from "@/lib/query/test-utils";

import { ProjectsPortfolio } from "./ProjectsPortfolio";
import { PORTFOLIO, PROJECTS, ETAPAS, portfolioPageData } from "./projects-portfolio.fixtures";
import {
  NO_ETAPA_KEY,
  buildEtapaSegments,
  filterByEtapa,
  formatDeliveryDate,
  portfolioById,
  sparklineText,
  etapaSteps,
} from "./projects-portfolio-data";

/** Renders the portfolio over a seeded `qk.proyectos.list()`, as the page's hydration leaves it. */
function renderPortfolio(patch: Partial<ProyectosPageData> = {}) {
  const client = createTestQueryClient();
  client.setQueryData(qk.proyectos.list(), portfolioPageData(patch));
  return renderWithQueryClient(<ProjectsPortfolio />, { client });
}

beforeEach(() => {
  nav.params = new URLSearchParams();
  nav.push.mockReset();
  nav.replace.mockReset();
  // The create invalidates the list, so the refetch needs page data (a query function never resolves to undefined).
  pageData.getProyectosPageData.mockReset().mockResolvedValue(portfolioPageData());
  catalog.fetchCatalogContacts.mockClear();
  catalog.fetchCatalogStaff.mockClear();
  list.onNewProject = null;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("ProjectsPortfolio", () => {
  it("renders from the hydrated query with 0 client action calls", async () => {
    const { client, state } = await hydrationRoundtrip((server) =>
      prefetch(server, proyectosPageOptions(), async () => portfolioPageData()),
    );
    renderWithQueryClient(<ProjectsPortfolio />, { client, hydrate: state });
    expect(screen.getByRole("heading", { name: "Proyectos" })).toBeTruthy();
    expect(screen.getByTestId("list-en_proceso")).toBeTruthy();
    expect(pageData.getProyectosPageData).not.toHaveBeenCalled();
    expect(catalog.fetchCatalogContacts).not.toHaveBeenCalled();
    expect(catalog.fetchCatalogStaff).not.toHaveBeenCalled();
  });

  it("has no Estilo switch: one experience", () => {
    renderPortfolio();
    expect(screen.queryByRole("radiogroup", { name: /estilo/i })).toBeNull();
  });

  it("Nuevo proyecto, in the header and in the list, goes to the Nuevo proyecto page", () => {
    renderPortfolio();
    fireEvent.click(screen.getByRole("button", { name: "Nuevo proyecto" }));
    expect(nav.push).toHaveBeenCalledWith("/proyectos/nuevo");
    nav.push.mockClear();
    act(() => list.onNewProject?.());
    expect(nav.push).toHaveBeenCalledWith("/proyectos/nuevo");
  });

  it("hides Nuevo proyecto from who cannot create projects", () => {
    renderPortfolio({ canCreateProject: false });
    expect(screen.queryByRole("button", { name: "Nuevo proyecto" })).toBeNull();
  });

  it("opens Terminados with ?seccion=terminados", () => {
    nav.params = new URLSearchParams("seccion=terminados");
    renderPortfolio();
    expect(screen.getByTestId("list-terminados")).toBeTruthy();
    expect(screen.queryByTestId("list-en_proceso")).toBeNull();
  });

  it("opens Prospectos only for who can manage them", () => {
    nav.params = new URLSearchParams("seccion=prospectos");
    renderPortfolio();
    expect(screen.queryByTestId("section-prospectos")).toBeNull();
    expect(screen.getByTestId("list-en_proceso")).toBeTruthy();
  });
});

describe("projects portfolio data", () => {
  it("filters by the current etapa, Sin etapa included; null keeps every project", () => {
    const listed = PROJECTS.filter((p) => p.status !== "completado");
    expect(filterByEtapa(listed, "diseno").map((p) => p.id)).toEqual(["p-lomas"]);
    expect(filterByEtapa(listed, "presale").map((p) => p.id)).toEqual(["p-andares"]);
    expect(filterByEtapa(listed, NO_ETAPA_KEY).map((p) => p.id)).toEqual(["p-pausado"]);
    expect(filterByEtapa(listed, "construccion")).toEqual([]);
    expect(filterByEtapa(listed, null)).toBe(listed);
  });

  it("formats delivery dates in lowercase es-MX", () => {
    expect(formatDeliveryDate("2026-11-12")).toBe("12 nov 2026");
  });

  it("draws a text sparkline", () => {
    expect(sparklineText([1, 2, 3])).toBe("▁▅█");
    expect(sparklineText([4, 4])).toBe("▁▁");
    expect(sparklineText([])).toBeNull();
  });

  it("counts projects per etapa in etapa order, plus Sin etapa", () => {
    const listed = PROJECTS.filter((p) => p.status !== "completado");
    const segments = buildEtapaSegments(listed, portfolioById(PORTFOLIO), ETAPAS);
    expect(segments.map((s) => [s.label, s.value])).toEqual([
      ["Presale", 1],
      ["Diseño", 1],
      ["Construcción", 0],
      ["Sin etapa", 1],
    ]);
    expect(segments[1]).toMatchObject({ colorVar: "var(--chart-2)", extra: { abiertas: 4, vencidas: 2, avance: "62%" } });
  });

  it("marks each etapa done, current or next", () => {
    expect(etapaSteps(PROJECTS[0], ETAPAS).map((s) => s.state)).toEqual(["done", "current", "next"]);
    expect(etapaSteps(PROJECTS[2], ETAPAS).map((s) => s.state)).toEqual(["next", "next", "next"]);
  });
});
