// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import { renderWithQueryClient } from "@/lib/query/test-utils";
import type { PerformanceReview, PersonaReviewsData } from "@/lib/types/talentos-v2";

const actions = vi.hoisted(() => ({
  createPerformanceReviewAction: vi.fn(),
  updatePerformanceReviewAction: vi.fn(),
  deletePerformanceReviewAction: vi.fn(),
}));
vi.mock("@/lib/actions/talentos-actions", () => actions);
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { EvaluacionesCard } from "./EvaluacionesCard";

const STAFF = "00000000-0000-4000-8000-000000000001";
const review = (id: string, periodLabel: string, reviewedOn: string, score: number): PerformanceReview => ({
  id,
  staffId: STAFF,
  periodLabel,
  reviewedOn,
  score,
  feedback: `Notas ${periodLabel}`,
  reviewerId: null,
  reviewerName: "Ana Ruiz",
});

const data = (over: Partial<PersonaReviewsData> = {}): PersonaReviewsData => ({
  reviews: [review("a", "2026 · 1.er semestre", "2026-06-30", 4), review("b", "2026 · 2.º semestre", "2026-12-12", 4.5)],
  canWrite: true,
  ...over,
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("EvaluacionesCard", () => {
  it("shows the latest review with score, period, date and feedback", () => {
    renderWithQueryClient(<EvaluacionesCard staffId={STAFF} data={data()} />);
    expect(screen.getByText("2026 · 2.º semestre")).toBeTruthy();
    expect(screen.getByText("4.5 / 5")).toBeTruthy();
    expect(screen.getByText("12 dic 2026")).toBeTruthy();
    expect(screen.queryByText("2026 · 1.er semestre")).toBeNull();
    expect(screen.getByRole("button", { name: "Ver todas (2)" })).toBeTruthy();
  });

  it("shows the empty state and no write buttons without reviews or access", () => {
    renderWithQueryClient(<EvaluacionesCard staffId={STAFF} data={{ reviews: [], canWrite: false }} />);
    expect(screen.getByText("Sin evaluaciones")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Nueva evaluación/ })).toBeNull();
  });

  it("lists all reviews in a sheet", () => {
    renderWithQueryClient(<EvaluacionesCard staffId={STAFF} data={data({ canWrite: false })} />);
    fireEvent.click(screen.getByRole("button", { name: "Ver todas (2)" }));
    expect(screen.getByText("2026 · 1.er semestre")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Editar evaluación/ })).toBeNull();
  });

  it("creates a review", async () => {
    actions.createPerformanceReviewAction.mockResolvedValue({ ok: true, data: review("c", "2027", "2027-01-10", 3) });
    renderWithQueryClient(<EvaluacionesCard staffId={STAFF} data={data()} />);
    fireEvent.click(screen.getByRole("button", { name: /Nueva evaluación/ }));
    fireEvent.change(screen.getByLabelText("Periodo"), { target: { value: "2027" } });
    fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2027-01-10" } });
    fireEvent.change(screen.getByLabelText("Calificación (1 a 5)"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(actions.createPerformanceReviewAction).toHaveBeenCalledWith({
        staffId: STAFF,
        periodLabel: "2027",
        reviewedOn: "2027-01-10",
        score: 3,
        feedback: null,
      }),
    );
  });

  it("rejects a score out of range without calling the action", async () => {
    renderWithQueryClient(<EvaluacionesCard staffId={STAFF} data={data()} />);
    fireEvent.click(screen.getByRole("button", { name: /Nueva evaluación/ }));
    fireEvent.change(screen.getByLabelText("Periodo"), { target: { value: "2027" } });
    fireEvent.change(screen.getByLabelText("Calificación (1 a 5)"), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.getByText("La calificación va de 1 a 5.")).toBeTruthy());
    expect(actions.createPerformanceReviewAction).not.toHaveBeenCalled();
  });
});
