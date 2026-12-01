// @vitest-environment happy-dom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ cancelVacationRequestAction: vi.fn() }));
vi.mock("@/lib/actions/vacations-actions", () => actions);
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("@/components/patterns/FormDialog", () => ({
  FormDialog: (props: {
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
import type { MyTimeOff } from "@/lib/vacations/time-off";

import { TimeOffRequests } from "./TimeOffRequests";
import { STAFF_ID, timeOffFixture } from "./time-off.fixtures";

function renderRequests() {
  const timeOff = timeOffFixture();
  const view = renderWithQueryClient(
    <TimeOffRequests staffId={timeOff.staffId} requests={timeOff.requests} today={timeOff.today} />,
  );
  view.client.setQueryData(qk.vacations.balance(STAFF_ID), timeOff);
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("TimeOffRequests", () => {
  it("lists the requests with type, duration and status", () => {
    renderRequests();
    expect(screen.getByText("Pendiente")).toBeTruthy();
    expect(screen.getByText("Aprobada")).toBeTruthy();
    expect(screen.getAllByText("Vacaciones").length).toBeGreaterThan(0);
  });

  it("cancels a request after confirming and marks the row", async () => {
    actions.cancelVacationRequestAction.mockResolvedValue({ ok: true, data: undefined });
    const { client } = renderRequests();
    fireEvent.click(screen.getAllByRole("button", { name: /^Cancelar la solicitud del/ })[0]!);
    expect(screen.getByRole("dialog", { name: "¿Cancelar esta solicitud?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar solicitud" }));
    await waitFor(() => expect(actions.cancelVacationRequestAction).toHaveBeenCalledTimes(1));
    const cancelledId = actions.cancelVacationRequestAction.mock.calls[0]?.[0] as string;
    await waitFor(() =>
      expect(client.getQueryData<MyTimeOff>(qk.vacations.balance(STAFF_ID))?.requests.find((r) => r.id === cancelledId)?.status).toBe(
        "cancelada",
      ),
    );
  });

  it("says an approved request returns its days", () => {
    renderRequests();
    // The approved request starts after today (2099-07-06 > 2099-06-01).
    const buttons = screen.getAllByRole("button", { name: /^Cancelar la solicitud del/ });
    fireEvent.click(buttons[buttons.length - 1]!);
    expect(screen.getByText(/vuelven a tu saldo/)).toBeTruthy();
  });

  it("shows the server error in the dialog", async () => {
    actions.cancelVacationRequestAction.mockResolvedValue({ ok: false, error: "STARTED" });
    renderRequests();
    fireEvent.click(screen.getAllByRole("button", { name: /^Cancelar la solicitud del/ })[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar solicitud" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/ya empezó/);
  });
});
