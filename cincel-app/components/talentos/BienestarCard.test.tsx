// @vitest-environment happy-dom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const setPersonaBenefitsAction = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions/talentos-actions", () => ({ setPersonaBenefitsAction }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { BienestarCard } from "@/components/talentos/BienestarCard";
import { renderWithQueryClient } from "@/lib/query/test-utils";
import type { Benefit, PersonaBienestarData } from "@/lib/types/talentos-v2";

const STAFF = "11111111-1111-4111-8111-111111111111";
const gym: Benefit = { id: "b1", name: "Gimnasio", icon: "dumbbell", description: "Membresía mensual", active: true, sortOrder: 0 };
const dental: Benefit = { id: "b2", name: "Seguro dental", icon: null, description: null, active: true, sortOrder: 1 };
const DATA: PersonaBienestarData = { assigned: [gym], catalog: [gym, dental] };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("BienestarCard", () => {
  it("shows the assigned prestaciones as tiles and no editor for a viewer", () => {
    renderWithQueryClient(<BienestarCard staffId={STAFF} data={DATA} canEdit={false} />);
    expect(screen.getByText("Bienestar Cincel")).toBeTruthy();
    expect(screen.getByText("Programas y beneficios activos")).toBeTruthy();
    expect(screen.getByText("Gimnasio")).toBeTruthy();
    expect(screen.queryByText("Seguro dental")).toBeNull();
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
  });

  it("says when nothing is assigned", () => {
    renderWithQueryClient(<BienestarCard staffId={STAFF} data={{ assigned: [], catalog: [gym] }} canEdit={false} />);
    expect(screen.getByText("Sin programas asignados.")).toBeTruthy();
  });

  it("opens the catalog with descriptions from Ver todos los programas", () => {
    renderWithQueryClient(<BienestarCard staffId={STAFF} data={DATA} canEdit={false} />);
    fireEvent.click(screen.getByRole("button", { name: /Ver todos los programas/ }));
    expect(screen.getByText("Membresía mensual")).toBeTruthy();
    expect(screen.getByText("Seguro dental")).toBeTruthy();
    expect(screen.getByText("Activo")).toBeTruthy();
  });

  it("assigns a prestación for canManagePeople", async () => {
    setPersonaBenefitsAction.mockResolvedValue({ ok: true, data: { staffId: STAFF } });
    renderWithQueryClient(<BienestarCard staffId={STAFF} data={DATA} canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    const save = screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Seguro dental" }));
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(setPersonaBenefitsAction).toHaveBeenCalledWith({ staffId: STAFF, benefitIds: ["b1", "b2"] }));
  });
});
