// @vitest-environment happy-dom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const createBenefitAction = vi.hoisted(() => vi.fn());
const updateBenefitAction = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions/talentos-actions", () => ({ createBenefitAction, updateBenefitAction }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { iconPickerMatches, SUGGESTED_BENEFIT_ICONS } from "@/components/talentos/BenefitIconPicker";
import { PrestacionesSettings, validateBenefitDraft } from "@/components/talentos/PrestacionesSettings";
import { renderWithQueryClient } from "@/lib/query/test-utils";
import type { BeneficiosCatalogData } from "@/lib/types/talentos-v2";

const DATA: BeneficiosCatalogData = {
  benefits: [{ id: "b1", name: "Gimnasio", icon: "dumbbell", description: "Membresía mensual", active: true, sortOrder: 0 }],
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("validateBenefitDraft", () => {
  it("requires a name and limits the lengths", () => {
    expect(validateBenefitDraft({ name: "  ", icon: null, description: "" }).name).toBeTruthy();
    expect(validateBenefitDraft({ name: "x".repeat(81), icon: null, description: "" }).name).toBeTruthy();
    expect(validateBenefitDraft({ name: "Ok", icon: null, description: "y".repeat(301) }).description).toBeTruthy();
    expect(validateBenefitDraft({ name: "Ok", icon: null, description: "" })).toEqual({});
  });
});

describe("iconPickerMatches", () => {
  it("offers the suggestions without a search and filters lucide names with one", () => {
    expect(iconPickerMatches("")).toEqual([...SUGGESTED_BENEFIT_ICONS]);
    const found = iconPickerMatches("heart");
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((name) => name.includes("heart"))).toBe(true);
    expect(iconPickerMatches("zzzzzzzz")).toEqual([]);
  });
});

describe("PrestacionesSettings", () => {
  it("lists the catalog and archives a prestación with its switch", async () => {
    updateBenefitAction.mockResolvedValue({ ok: true, data: DATA.benefits[0] });
    renderWithQueryClient(<PrestacionesSettings data={DATA} />);
    expect(screen.getByText("Gimnasio")).toBeTruthy();
    fireEvent.click(screen.getByRole("switch", { name: "Activa: Gimnasio" }));
    await waitFor(() => expect(updateBenefitAction).toHaveBeenCalledWith({ id: "b1", patch: { active: false } }));
  });

  it("creates a prestación from the dialog and validates the name first", async () => {
    createBenefitAction.mockResolvedValue({ ok: true, data: { ...DATA.benefits[0], id: "b2", name: "Seguro dental" } });
    renderWithQueryClient(<PrestacionesSettings data={DATA} />);
    fireEvent.click(screen.getByRole("button", { name: "Nueva prestación" }));
    fireEvent.click(screen.getByRole("button", { name: "Crear prestación" }));
    expect(await screen.findByText("Escribe el nombre de la prestación.")).toBeTruthy();
    expect(createBenefitAction).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Seguro dental" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear prestación" }));
    await waitFor(() =>
      expect(createBenefitAction).toHaveBeenCalledWith({ name: "Seguro dental", icon: null, description: null }),
    );
  });
});
