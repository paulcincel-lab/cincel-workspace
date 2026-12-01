// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StyleProvider } from "@/components/shell/StyleProvider";
import { qk } from "@/lib/query/keys";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import type { PresentationStyle, ThemeId } from "@/lib/types/redesign";
import { THEME_IDS } from "@/lib/ui/themes";

const actions = vi.hoisted(() => ({
  requestVacationAction: vi.fn(),
  cancelVacationRequestAction: vi.fn(),
}));
vi.mock("@/lib/actions/vacations-actions", () => actions);
vi.mock("@/lib/actions/time-off-actions", () => ({ fetchMyTimeOffAction: vi.fn() }));
vi.mock("@/lib/actions/page-data/biblioteca-actions", () => ({
  getBibliotecaPageData: vi.fn(),
  getMisVacacionesPageData: vi.fn(),
}));
vi.mock("@/lib/google/use-drive-status", () => ({ useDriveStatus: () => ({ configured: false, isLoading: false }) }));

import { MiTiempoLibre } from "./MiTiempoLibre";
import { STAFF_ID, timeOffFixture } from "./time-off.fixtures";

const STYLES: PresentationStyle[] = ["visual", "esencial", "analitico"];
const MODES = ["light", "dark"] as const;

async function seriousViolations(root: Element) {
  // Color contrast needs real layout, which happy-dom does not provide.
  const results = await axe.run(root, { rules: { "color-contrast": { enabled: false } } });
  return results.violations
    .filter((v) => v.impact === "critical" || v.impact === "serious")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

function applyTheme(theme: ThemeId, mode: (typeof MODES)[number]) {
  const html = document.documentElement;
  html.setAttribute("lang", "es");
  html.setAttribute("data-theme", mode);
  html.setAttribute("data-theme-id", theme);
  html.classList.toggle("dark", mode === "dark");
}

function renderPage(style: PresentationStyle) {
  const client = createTestQueryClient();
  client.setQueryData(qk.vacations.balance(STAFF_ID), timeOffFixture());
  return renderWithQueryClient(
    <StyleProvider style={style} scope="staff">
      <main>
        <MiTiempoLibre staffId={STAFF_ID} year={2099} />
      </main>
    </StyleProvider>,
    { client },
  );
}

afterEach(() => {
  cleanup();
  const html = document.documentElement;
  html.removeAttribute("data-theme");
  html.removeAttribute("data-theme-id");
  html.classList.remove("dark");
});

describe("Mi tiempo libre accessibility", () => {
  for (const theme of THEME_IDS) {
    for (const mode of MODES) {
      for (const style of STYLES) {
        it(`has no serious axe violations · ${theme} ${mode} · ${style}`, async () => {
          applyTheme(theme, mode);
          const { container } = renderPage(style);
          expect(await seriousViolations(container)).toEqual([]);
        });
      }
    }
  }

  it("the request sheet has no serious axe violations", async () => {
    applyTheme("azul", "light");
    renderPage("visual");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Solicitar tiempo libre" }));
    });
    expect(await seriousViolations(document.body)).toEqual([]);
  });

  it("the year strip scrolls inside its card and lists every month in text", () => {
    renderPage("visual");
    const strip = screen.getByRole("region", { name: "Calendario de 2099" });
    expect(strip.className).toContain("overflow-x-auto");
    expect(strip.textContent).toContain("diciembre: 2 días por aprobar, 1 festivo");
  });
});
