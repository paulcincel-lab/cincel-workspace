// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { qk } from "@/lib/query/keys";
import type { PersonaSkillsData } from "@/lib/types/talentos-v2";

const addAction = vi.fn();
const removeAction = vi.fn();
const reorderAction = vi.fn();

vi.mock("@/lib/actions/talentos-actions", () => ({
  addPersonaSkillAction: (v: unknown) => addAction(v),
  removePersonaSkillAction: (v: unknown) => removeAction(v),
  reorderPersonaSkillsAction: (v: unknown) => reorderAction(v),
}));
vi.mock("@/lib/actions/page-data/talentos-v2-actions", () => ({
  getPersonaSkillsData: vi.fn(),
  getPersonasOverviewPage: vi.fn(),
  getPersonaPerfilData: vi.fn(),
  getPersonaExperienciaData: vi.fn(),
  getPersonaAnalisisData: vi.fn(),
  getPersonaBienestarData: vi.fn(),
  getPersonaReviewsData: vi.fn(),
  getBeneficiosCatalogData: vi.fn(),
}));

import { HABILIDADES_DUPLICATE, HABILIDADES_EMPTY, HabilidadesCard } from "./HabilidadesCard";

const ID = "11111111-1111-4111-8111-111111111111";
const data: PersonaSkillsData = {
  skills: [
    { id: "s1", label: "Revit", sortOrder: 0 },
    { id: "s2", label: "Renders 3D", sortOrder: 1 },
  ],
  suggestions: ["AutoCAD", "Excel"],
};

function renderCard(canEdit: boolean, seed: PersonaSkillsData = data) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(qk.personas.skills(ID), seed);
  return render(
    <QueryClientProvider client={qc}>
      <HabilidadesCard staffId={ID} data={seed} canEdit={canEdit} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  addAction.mockReset();
  removeAction.mockReset();
  reorderAction.mockReset();
});
afterEach(cleanup);

describe("HabilidadesCard", () => {
  it("shows the chips and no editor for a viewer who cannot manage", () => {
    renderCard(false);
    expect(screen.getByText("Revit")).toBeTruthy();
    expect(screen.getByText("Renders 3D")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
  });

  it("shows the empty copy", () => {
    renderCard(false, { skills: [], suggestions: [] });
    expect(screen.getByText(HABILIDADES_EMPTY)).toBeTruthy();
  });

  it("adds a suggestion", async () => {
    addAction.mockResolvedValue({ ok: true, data: { id: "s3", label: "Excel", sortOrder: 2 } });
    renderCard(true);
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Excel" }));
    await waitFor(() => expect(addAction).toHaveBeenCalledWith({ staffId: ID, label: "Excel" }));
  });

  it("refuses a duplicate label without calling the server", async () => {
    renderCard(true);
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.change(await screen.findByLabelText("Nueva habilidad"), { target: { value: "  revit " } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    expect((await screen.findByRole("alert")).textContent).toBe(HABILIDADES_DUPLICATE);
    expect(addAction).not.toHaveBeenCalled();
  });

  it("removes and reorders", async () => {
    removeAction.mockResolvedValue({ ok: true, data: { skillId: "s1" } });
    reorderAction.mockResolvedValue({ ok: true, data: { staffId: ID } });
    renderCard(true);
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Bajar Revit" }));
    await waitFor(() => expect(reorderAction).toHaveBeenCalledWith({ staffId: ID, skillIds: ["s2", "s1"] }));
    fireEvent.click(screen.getByRole("button", { name: "Quitar Revit" }));
    await waitFor(() => expect(removeAction).toHaveBeenCalledWith({ staffId: ID, skillId: "s1" }));
  });
});
