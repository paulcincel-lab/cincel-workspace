// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn() }),
  usePathname: () => "/proyectos",
}));
const pageData = vi.hoisted(() => ({
  getProyectosCounts: vi.fn(),
  getProyectosTrend: vi.fn(),
  getProspectosPage: vi.fn(async () => ({ rows: [], kpis: {} })),
  getTerminadosPage: vi.fn(async () => ({ rows: [] })),
  getProyectoFotos: vi.fn(),
}));
vi.mock("@/lib/actions/page-data/proyectos-v2-actions", () => pageData);
vi.mock("@/lib/actions/page-data/proyectos-actions", () => ({}));
// The tabs and the trend card have their own tests; here they only show what they were given.
vi.mock("@/components/widgets/SectionTabs", () => ({
  SectionTabs: ({ items, current }: { items: { id: string; label: string; href: string; count?: number }[]; current: string }) => (
    <nav>
      {items.map((item) => (
        <a key={item.id} href={item.href} aria-current={item.id === current ? "page" : undefined}>
          {item.label} {item.count}
        </a>
      ))}
    </nav>
  ),
}));
vi.mock("@/components/widgets/TrendCard", () => ({
  TrendCard: ({ label, value, rangeLabel }: { label: string; value: string; rangeLabel: string }) => (
    <section aria-label={label}>
      {value} {rangeLabel}
    </section>
  ),
}));

import { qk } from "@/lib/query/keys";
import { createTestQueryClient } from "@/lib/query/test-utils";
import type { PortfolioTrend, SectionCounts } from "@/lib/types/proyectos-v2";

import { ProjectsSections } from "./ProjectsSections";

const COUNTS: SectionCounts = { prospectos: 3, en_proceso: 7, terminados: 12, en_pausa: 0, total: 19 };
const TREND: PortfolioTrend = {
  unit: "pct",
  total: 62.5,
  changePct: 4.2,
  points: [
    { on: "2026-11-01", value: 1 },
    { on: "2026-11-30", value: 2 },
  ],
  from: "2026-11-01",
  to: "2026-11-30",
};

function renderSections(trend: PortfolioTrend = TREND, canSeeProspectos = true, section: "en_proceso" | "terminados" | "prospectos" = "en_proceso") {
  const client = createTestQueryClient();
  client.setQueryData(qk.proyectos.counts(), COUNTS);
  client.setQueryData(qk.proyectos.trend(), trend);
  render(
    <QueryClientProvider client={client}>
      <ProjectsSections section={section} canSeeProspectos={canSeeProspectos} pausedCount={2} />
    </QueryClientProvider>,
  );
  return client;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ProjectsSections", () => {
  it("shows the tabs with counts, the four tiles and the trend", () => {
    renderSections();
    expect(screen.getByRole("link", { name: "Prospectos 3" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "En proceso 7" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Terminados 12" }).getAttribute("href")).toBe("/proyectos?seccion=terminados");
    expect(screen.getByText("Proyectos totales")).toBeTruthy();
    expect(screen.getByText("19")).toBeTruthy();
    expect(screen.getByText("En pausa")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Avance general del portafolio" }).textContent).toBe("62.5 % últimos 30 días");
  });

  it("hides Prospectos without access and the trend without admin data", () => {
    renderSections({ ...TREND, total: null, points: [] }, false);
    expect(screen.queryByRole("link", { name: /Prospectos/ })).toBeNull();
    expect(screen.queryByRole("region", { name: "Avance general del portafolio" })).toBeNull();
  });

  it("shows the trend only on En proceso", () => {
    renderSections(TREND, true, "terminados");
    expect(screen.queryByRole("region", { name: "Avance general del portafolio" })).toBeNull();
  });

  it("prefetches Terminados once when its tab is hovered, and never calls for En proceso", async () => {
    const client = renderSections();
    fireEvent.mouseOver(screen.getByRole("link", { name: "En proceso 7" }));
    expect(pageData.getTerminadosPage).not.toHaveBeenCalled();
    fireEvent.mouseOver(screen.getByRole("link", { name: "Terminados 12" }));
    fireEvent.focus(screen.getByRole("link", { name: "Terminados 12" }));
    await vi.waitFor(() => expect(pageData.getTerminadosPage).toHaveBeenCalledTimes(1));
    expect(client.getQueryCache().findAll({ queryKey: ["proyectos", "terminados"] })).toHaveLength(1);
  });

  it("shows the shared KPI row only on En proceso", () => {
    renderSections();
    expect(screen.getByText("Proyectos totales")).toBeTruthy();
    cleanup();
    renderSections(TREND, true, "terminados");
    expect(screen.queryByText("Proyectos totales")).toBeNull();
    cleanup();
    renderSections(TREND, true, "prospectos");
    expect(screen.queryByText("Proyectos totales")).toBeNull();
  });

  it("switches section from a tile without a server render of the other Estilos", () => {
    renderSections();
    fireEvent.click(screen.getByRole("button", { name: /Terminados/ }));
    expect(nav.push).toHaveBeenCalledWith("/proyectos?seccion=terminados", { scroll: false });
  });
});
