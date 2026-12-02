// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/proyectos/p1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/actions/page-data/proyectos-actions", () => ({
  getProyectoResumenData: vi.fn(),
  getProyectoResumenSummary: vi.fn(),
  getProyectoHistoryPage: vi.fn(async () => ({ events: [], nextCursor: null })),
}));
vi.mock("@/lib/actions/tasks-actions", () => ({ createUserTaskAction: vi.fn(), setTaskStatusAction: vi.fn() }));
// Quick-add: created tasks come back through the task numbers.
vi.mock("@/components/tareas/quick-add-create", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/tareas/quick-add-create")>()),
  useQuickAddCreate: () => ({ create: vi.fn(async () => ({ id: "t-new", title: "Nueva" })), undo: vi.fn() }),
}));
vi.mock("@/lib/stores/quick-add-store", () => ({
  useQuickAddRecent: (select: (state: { recent: string[] }) => unknown) => select({ recent: [] }),
}));
// The Resumen's quick-add and check boxes need a viewer who may create and change tasks.
vi.mock("@/lib/auth/permissions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/permissions")>();
  return {
    ...actual,
    resolveActivitiesCapabilities: (user: Parameters<typeof actual.resolveActivitiesCapabilities>[0]) => ({
      ...actual.resolveActivitiesCapabilities(user),
      canViewActivities: true,
      canCreateActivity: true,
      canChangeResponsible: true,
    }),
  };
});
vi.mock("@/lib/actions/preferences-actions", () => ({ updateMyPreferencesAction: vi.fn(async () => ({})) }));
// Custom permission overrides live in localStorage; stub it so the tests use the default matrix.
vi.mock("@/lib/repositories/browser-state-repository", () => ({
  readStorage: vi.fn().mockReturnValue(null),
  writeStorage: vi.fn(),
  removeStorage: vi.fn(),
  readJsonStorage: vi.fn((_key: string, fallback: unknown) => fallback),
}));
vi.mock("@/lib/etapas/compat", () => {
  const slots: Record<string, 1 | 2 | 3> = { presale: 1, diseno: 2, construccion: 3 };
  const labels: Record<string, string> = { presale: "Presale", diseno: "Diseño", construccion: "Construcción" };
  return {
    canSeeAdminData: () => true,
    listEtapas: async () => [],
    etapaLabel: (key: string) => labels[key] ?? key,
    etapaColorSlot: (key: string) => slots[key] ?? null,
    etapaColorVar: (key: string) => (slots[key] ? `var(--chart-${slots[key]})` : "var(--muted-foreground)"),
    phaseLabel: () => null,
  };
});

import { QueryClientProvider } from "@tanstack/react-query";
import { qk } from "@/lib/query/keys";
import { createTestQueryClient } from "@/lib/query/test-utils";
import { HISTORY_EVENTS, TASK_ROWS } from "@/tests/unit/fixtures/project-summary";
import { THEME_IDS } from "@/lib/ui/themes";
import { fixtureSummaryInput } from "@/tests/unit/fixtures/project-summary";
import { seedResumenTasks } from "@/tests/unit/fixtures/resumen-summary";
import { settle } from "@/tests/helpers/settle";

import { ProjectSummaryContent } from "./ProjectSummary";
import { ProjectTabs } from "./ProjectTabs";

const MODES = ["light", "dark"] as const;

async function seriousViolations(container: HTMLElement) {
  await settle();
  // Color contrast needs real layout and rendering, which happy-dom doesn't provide;
  // the token pairs are covered by `CONTRAST_PAIRS` / `checkContrast` in lib/ui/contrast.ts.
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
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("data-theme-id");
  document.documentElement.classList.remove("dark");
});

function setTheme(theme: string, mode: "light" | "dark") {
  document.documentElement.setAttribute("data-theme-id", theme);
  document.documentElement.setAttribute("data-theme", mode);
  document.documentElement.classList.toggle("dark", mode === "dark");
}

function Page({ restricted }: { restricted: boolean }) {
  const input = fixtureSummaryInput(restricted ? { showBudget: false, showClientContacts: false } : {});
  // The Resumen reads the task numbers and the history, prefetched by the page.
  const client = createTestQueryClient();
  seedResumenTasks(client, input, TASK_ROWS, { includeAdmin: !restricted });
  client.setQueryData(qk.proyectos.history(input.project.id), {
    pages: [{ events: HISTORY_EVENTS, nextCursor: null }],
    pageParams: [null],
  });
  return (
    <QueryClientProvider client={client}>
      <main>
        <ProjectTabs
          project={{
            id: input.project.id,
            name: input.project.name,
            etapa: input.project.currentWorkflow,
            projectType: input.project.projectType,
            addressCity: input.project.addressCity,
            manager: input.project.manager,
          }}
          active="resumen"
          counts={{ tareas: 39, archivos: 3, clientes: 2 }}
          canManagePortal={!restricted}
        />
        <ProjectSummaryContent data={input} />
      </main>
    </QueryClientProvider>
  );
}

describe("Proyecto · Resumen accessibility", () => {
  for (const theme of THEME_IDS) {
    for (const mode of MODES) {
      it(`has no serious axe violations in ${theme} / ${mode}`, async () => {
        setTheme(theme, mode);
        for (const restricted of [false, true]) {
          const { container, unmount } = render(<Page restricted={restricted} />);
          expect(await seriousViolations(container)).toEqual([]);
          unmount();
        }
      });
    }
  }

  it("each chart has role img, label and a hidden data table", () => {
    render(<Page restricted={false} />);
    for (const name of ["Tareas por estatus", "Avance por etapa"]) {
      const region = screen.getByRole("region", { name });
      const chart = region.querySelector('[role="img"]');
      expect(chart?.getAttribute("aria-label")?.length ?? 0).toBeGreaterThan(0);
      const table = region.querySelector("table.sr-only");
      expect(table).not.toBeNull();
      expect(table?.querySelector("caption")).not.toBeNull();
      expect(table?.querySelectorAll("tbody tr").length ?? 0).toBeGreaterThan(0);
    }
    // The progress ring is a labelled image too.
    expect(screen.getByRole("img", { name: /^Avance 82 %/ })).toBeTruthy();
  });
});
