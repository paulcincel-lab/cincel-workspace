// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";

// The single Resumen view owns the markup (ResumenV2.test.tsx); here it prints the data it gets.
vi.mock("@/components/proyectos/ProjectResumenView", () => ({
  ProjectResumenView: ({ data }: { data: { project: { name: string } } }) => (
    <section aria-label="Resumen" data-view="resumen">
      {data.project.name}
    </section>
  ),
}));

// The page prefetches the Resumen; a client call here would be a bug.
const actions = vi.hoisted(() => ({
  getProyectoResumenData: vi.fn(),
  getProyectoResumenSummary: vi.fn(),
  getProyectoHistoryPage: vi.fn(),
}));
vi.mock("@/lib/actions/page-data/proyectos-actions", () => actions);

import { qk } from "@/lib/query/keys";
import { proyectoResumenOptions } from "@/lib/query/options/proyectos";
import { prefetch } from "@/lib/query/server";
import { createTestQueryClient, hydrationRoundtrip, renderWithQueryClient } from "@/lib/query/test-utils";
import { fixtureSummaryInput } from "@/tests/unit/fixtures/project-summary";

import { ProjectSummary, RESUMEN_NOT_FOUND_TITLE } from "./ProjectSummary";

afterEach(cleanup);

describe("ProjectSummary", () => {
  it("renders the single Resumen view from the hydrated Resumen with 0 client action calls", async () => {
    const input = fixtureSummaryInput();
    const { client, state } = await hydrationRoundtrip(async (server) => {
      await prefetch(server, proyectoResumenOptions("p1"), async () => input);
    });
    renderWithQueryClient(<ProjectSummary projectId="p1" />, { client, hydrate: state });
    expect(screen.getByRole("region", { name: "Resumen" }).textContent).toBe("Local Espinopapa");
    expect(actions.getProyectoResumenData).not.toHaveBeenCalled();
    expect(actions.getProyectoResumenSummary).not.toHaveBeenCalled();
    expect(actions.getProyectoHistoryPage).not.toHaveBeenCalled();
  });

  it("shows the not-found state when the Resumen is null", () => {
    const client = createTestQueryClient();
    client.setQueryData(qk.proyectos.resumen("p1"), null);
    renderWithQueryClient(<ProjectSummary projectId="p1" />, { client });
    expect(screen.getByText(RESUMEN_NOT_FOUND_TITLE)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Resumen" })).toBeNull();
    expect(actions.getProyectoResumenData).not.toHaveBeenCalled();
  });
});
