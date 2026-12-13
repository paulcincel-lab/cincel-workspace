// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";

vi.mock("@/lib/actions/preferences-actions", () => ({
  updateMyPreferencesAction: vi.fn(),
  fetchMyPreferencesAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const search = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search.value),
}));

import ProyectosLayout from "@/app/(staff)/proyectos/layout";
import { PageHeader } from "@/components/widgets/PageHeader";
import { EstiloOverrideProvider, NoEstilosProvider, StyleProvider, useStyle } from "@/components/shell/StyleProvider";

function Probe() {
  const { style, isOverridden, isFixed } = useStyle();
  return <output data-testid="probe">{`${style}|${isOverridden}|${isFixed}`}</output>;
}

function renderStaff(ui: ReactElement) {
  return render(
    <StyleProvider style="analitico" scope="staff">
      <EstiloOverrideProvider>{ui}</EstiloOverrideProvider>
    </StyleProvider>,
  );
}

afterEach(() => {
  cleanup();
  search.value = "";
});

describe("pages without Estilos (/proyectos)", () => {
  it("hides the Estilo switch under the /proyectos layout", () => {
    renderStaff(
      <ProyectosLayout>
        <PageHeader title="Proyectos" />
      </ProyectosLayout>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Proyectos" })).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Estilo" })).toBeNull();
  });

  it("ignores ?estilo= and keeps the stored style", () => {
    search.value = "estilo=visual";
    renderStaff(
      <NoEstilosProvider>
        <Probe />
      </NoEstilosProvider>,
    );
    expect(screen.getByTestId("probe").textContent).toBe("analitico|false|true");
  });

  it("other pages still show the switch and honor ?estilo=", () => {
    search.value = "estilo=visual";
    renderStaff(
      <>
        <PageHeader title="Tareas" />
        <Probe />
      </>,
    );
    expect(screen.getAllByRole("radiogroup", { name: "Estilo" })).toHaveLength(1);
    expect(screen.getByTestId("probe").textContent).toBe("visual|true|false");
  });
});
