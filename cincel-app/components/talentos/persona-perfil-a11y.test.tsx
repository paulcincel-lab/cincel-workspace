// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import axe from "axe-core";
import { Suspense } from "react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/personas/equipo/x",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/actions/page-data/talentos-v2-actions", () => ({}));
vi.mock("@/lib/actions/page-data/personas-actions", () => ({}));
vi.mock("@/lib/actions/people-actions", () => ({ fetchPersonaDetailAction: vi.fn() }));
vi.mock("@/lib/actions/positions-actions", () => ({ fetchPositionsAction: vi.fn() }));
vi.mock("@/lib/actions/talentos-actions", () => ({
  updatePersonaLaboralAction: vi.fn(),
  addPersonaSkillAction: vi.fn(),
  removePersonaSkillAction: vi.fn(),
  reorderPersonaSkillsAction: vi.fn(),
}));

import { qk } from "@/lib/query/keys";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import { appearanceStyleBlock, toCssVars } from "@/lib/ui/appearance-css";
import { THEME_IDS, THEME_PRESETS } from "@/lib/ui/themes";

import { PERFIL_ID, perfilFixture } from "./perfil.fixtures";
import { PersonaPerfilPage } from "./PersonaPerfilPage";

const MODES = ["light", "dark"] as const;

function applyTheme(theme: (typeof THEME_IDS)[number], mode: (typeof MODES)[number]) {
  const preset = THEME_PRESETS[theme];
  const style = document.createElement("style");
  style.id = "appearance";
  style.textContent = appearanceStyleBlock({ light: toCssVars(preset, "light"), dark: toCssVars(preset, "dark") });
  document.head.appendChild(style);
  const html = document.documentElement;
  html.setAttribute("data-theme", mode);
  html.setAttribute("data-theme-id", theme);
  html.classList.toggle("dark", mode === "dark");
}

afterEach(() => {
  cleanup();
  document.getElementById("appearance")?.remove();
  const html = document.documentElement;
  html.removeAttribute("data-theme");
  html.removeAttribute("data-theme-id");
  html.classList.remove("dark");
});

describe("PersonaPerfilPage accessibility", () => {
  for (const theme of THEME_IDS) {
    for (const mode of MODES) {
      it(`has no serious or critical axe violations (${theme}, ${mode})`, async () => {
        applyTheme(theme, mode);
        const client = createTestQueryClient();
        client.setQueryData(qk.personas.perfil(PERFIL_ID), perfilFixture());
        client.setQueryData(qk.personas.skills(PERFIL_ID), { skills: [], suggestions: [] });
        client.setQueryData(qk.personas.experiencia(PERFIL_ID), { items: [], total: 0 });
        client.setQueryData(qk.personas.analisis(PERFIL_ID), null);
        client.setQueryData(qk.personas.bienestar(PERFIL_ID), { assigned: [], catalog: [] });
        client.setQueryData(qk.personas.reviews(PERFIL_ID), { reviews: [], canWrite: false });
        client.setQueryData(qk.personas.detail(PERFIL_ID), null);
        const { container } = renderWithQueryClient(
          <main>
            <Suspense fallback={null}>
              <PersonaPerfilPage staffId={PERFIL_ID} isSelf canDecideVacations />
            </Suspense>
          </main>,
          { client },
        );
        // Color contrast needs real layout; token contrast is covered by the theme tests.
        const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
        const serious = results.violations
          .filter((v) => v.impact === "critical" || v.impact === "serious")
          .map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.html) }));
        expect(serious).toEqual([]);
      });
    }
  }
});
