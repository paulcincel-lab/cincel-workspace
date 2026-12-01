// @vitest-environment happy-dom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ requestVacationAction: vi.fn() }));
vi.mock("@/lib/actions/vacations-actions", () => actions);
vi.mock("@/lib/google/use-drive-status", () => ({ useDriveStatus: () => ({ configured: false, isLoading: false }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

// The sheet shell is the pattern's concern: it only shows the fields, the inline error and the submit button.
vi.mock("@/components/patterns/FormSheet", () => ({
  FormSheet: (props: {
    title: string;
    open: boolean;
    onSubmit(): Promise<void>;
    submitLabel: string;
    error?: string | null;
    children: ReactNode;
  }) =>
    props.open ? (
      <div role="dialog" aria-label={props.title}>
        {props.children}
        {props.error ? <div role="alert">{props.error}</div> : null}
        <button type="button" onClick={() => void props.onSubmit()}>
          {props.submitLabel}
        </button>
      </div>
    ) : null,
}));

import { qk } from "@/lib/query/keys";
import { renderWithQueryClient } from "@/lib/query/test-utils";

import { TimeOffRequestForm } from "./TimeOffRequestForm";
import { STAFF_ID, VACACIONES, timeOffFixture } from "./time-off.fixtures";

function renderForm() {
  const timeOff = timeOffFixture();
  const view = renderWithQueryClient(<TimeOffRequestForm timeOff={timeOff} />);
  const invalidate = vi.spyOn(view.client, "invalidateQueries");
  return { ...view, invalidate };
}

function open() {
  fireEvent.click(screen.getByRole("button", { name: "Solicitar tiempo libre" }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("TimeOffRequestForm", () => {
  it("counts working days without weekends and holidays, and says what is left", () => {
    renderForm();
    open();
    // Monday 14 to Friday 18 December 2099, with Wednesday 16 a holiday: 4 days.
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2099-12-14" } });
    fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2099-12-18" } });
    expect(screen.getByText("Cuenta como 4 días (sin fines de semana ni festivos).")).toBeTruthy();
    expect(screen.getByText("Te quedarán 6 días")).toBeTruthy();
  });

  it("counts a half day as medio día", () => {
    renderForm();
    open();
    fireEvent.click(screen.getByRole("radio", { name: "Medio día" }));
    fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2099-12-14" } });
    expect(screen.getByText("Cuenta como medio día (sin fines de semana ni festivos).")).toBeTruthy();
    expect(screen.getByText("Te quedarán 9.5 días")).toBeTruthy();
  });

  it("sends the request with the type and the duration", async () => {
    actions.requestVacationAction.mockResolvedValue({ ok: true, data: { id: "new" } });
    const { invalidate } = renderForm();
    open();
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2099-12-14" } });
    fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2099-12-15" } });
    fireEvent.change(screen.getByLabelText("Comentario"), { target: { value: "  Fin de año  " } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar solicitud" }));

    await waitFor(() =>
      expect(actions.requestVacationAction).toHaveBeenCalledWith({
        absenceTypeId: VACACIONES.id,
        from: "2099-12-14",
        to: "2099-12-15",
        duration: "dia",
        comment: "Fin de año",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toContainEqual(qk.vacations.balance(STAFF_ID));
  });

  it("shows the server error inline and keeps the sheet open", async () => {
    actions.requestVacationAction.mockResolvedValue({ ok: false, error: "OVERLAP: req-1" });
    renderForm();
    open();
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2099-12-14" } });
    fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2099-12-15" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar solicitud" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Ya tienes una solicitud en esas fechas.");
    expect(screen.getByRole("dialog", { name: "Solicitar tiempo libre" })).toBeTruthy();
  });

  it("does not send a range with no working days", async () => {
    renderForm();
    open();
    // Saturday and Sunday.
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2099-12-12" } });
    fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2099-12-13" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar solicitud" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Esas fechas no tienen días hábiles: son fin de semana o festivos.");
    expect(actions.requestVacationAction).not.toHaveBeenCalled();
  });

  it("says who approves", () => {
    renderForm();
    open();
    expect(screen.getByText(/Quién aprueba: Tu líder directo/)).toBeTruthy();
  });
});
