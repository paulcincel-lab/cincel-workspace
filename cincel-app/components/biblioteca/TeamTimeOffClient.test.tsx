// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  decide: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  pageData: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));
vi.mock("@/lib/actions/vacations-actions", () => ({ decideVacationAction: mocks.decide }));
vi.mock("@/lib/actions/page-data/vacations-team-actions", () => ({ getTeamTimeOffPageData: mocks.pageData }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/shell/PageHeader", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock("@/components/patterns/FormDialog", () => ({
  FormDialog: (props: {
    title: string;
    open: boolean;
    onSubmit(): Promise<void>;
    submitLabel: string;
    error?: string | null;
    children: React.ReactNode;
  }) =>
    props.open ? (
      <div role="dialog" aria-label={props.title}>
        {props.children}
        {props.error ? <p role="alert">{props.error}</p> : null}
        <button type="button" onClick={() => void props.onSubmit()}>
          {props.submitLabel}
        </button>
      </div>
    ) : null,
}));
vi.mock("@/components/shell/EmptyState", () => ({
  EmptyState: ({ title }: { title: string }) => <p>{title}</p>,
}));

import { StyleProvider } from "@/components/shell/StyleProvider";
import { qk } from "@/lib/query/keys";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import type { TeamTimeOffData, TimeOffQueueItem } from "@/lib/vacations/team-time-off";

import { TeamTimeOffClient } from "./TeamTimeOffClient";

const queueItem: TimeOffQueueItem = {
  id: "req-ana",
  staffId: "ana",
  name: "Ana Torres",
  puesto: "Arquitecta",
  areas: ["Construcción"],
  from: "2026-12-22",
  to: "2026-12-24",
  days: 3,
  duration: "dia",
  half: null,
  fromTime: null,
  toTime: null,
  comment: "Viaje familiar",
  typeId: "t-vac",
  typeName: "Vacaciones",
  hasAttachment: false,
  status: "pendiente",
  level: 1,
  sendsToSecondLevel: false,
  firstDeciderId: null,
  firstDeciderName: null,
  requestedAt: "2026-11-02T16:00:00.000Z",
  balanceAfter: 9,
  conflicts: [
    { kind: "area", area: "Construcción", names: ["Beto Ruiz"], peakOut: 2, total: 5, overLimit: false },
    { kind: "entrega", projectName: "Casa Roble", date: "2026-12-23" },
  ],
  canDecide: true,
};

function data(overrides: Partial<TeamTimeOffData> = {}): TeamTimeOffData {
  return {
    viewer: { staffId: "viewer", canDecide: true },
    month: "2026-12",
    workDays: [1, 2, 3, 4, 5],
    holidays: [{ date: "2026-12-25", name: "Navidad", halfDay: false }],
    people: [
      { staffId: "ana", name: "Ana Torres", puesto: "Arquitecta", areas: ["Construcción"] },
      { staffId: "beto", name: "Beto Ruiz", puesto: "Residente", areas: ["Construcción"] },
      { staffId: "dario", name: "Darío Paz", puesto: "Diseñador", areas: ["Diseño"] },
    ],
    absences: [
      { id: "a1", staffId: "beto", from: "2026-12-22", to: "2026-12-23", days: 2, duration: "dia", half: null, status: "aprobada", typeId: "t-vac", typeName: "Vacaciones" },
    ],
    types: [
      { id: "t-vac", name: "Vacaciones", colorSlot: 1 },
      { id: "t-inc", name: "Incapacidad", colorSlot: 2 },
    ],
    queue: [queueItem],
    maxAreaOut: null,
    ...overrides,
  };
}

function renderPage(value: TeamTimeOffData) {
  const client = createTestQueryClient();
  client.setQueryData(qk.vacations.team("2026-12"), value);
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const view = renderWithQueryClient(
    <StyleProvider style="visual" scope="staff">
      <TeamTimeOffClient month="2026-12" />
    </StyleProvider>,
    { client },
  );
  return { ...view, invalidate };
}

beforeEach(() => {
  mocks.decide.mockReset();
  mocks.toastSuccess.mockReset();
  mocks.toastError.mockReset();
});
afterEach(cleanup);

describe("TeamTimeOffClient", () => {
  it("shows the queue with balance and conflicts to a decider", () => {
    renderPage(data());
    expect(screen.getByRole("heading", { name: "Por decidir" })).toBeTruthy();
    expect(screen.getByText("Le quedarían 9 días")).toBeTruthy();
    const conflicts = screen.getByRole("list", { name: "Choques de la solicitud de Ana Torres" });
    expect(within(conflicts).getByText(/Beto Ruiz de Construcción también está fuera/)).toBeTruthy();
    expect(within(conflicts).getByText(/Entrega de Casa Roble/)).toBeTruthy();
  });

  it("hides the queue and the Tipo filter from a viewer who cannot decide, and masks the type", () => {
    renderPage(
      data({
        viewer: { staffId: "dario", canDecide: false },
        queue: [],
        types: [],
        absences: [
          { id: "a1", staffId: "beto", from: "2026-12-22", to: "2026-12-23", days: 2, duration: "dia", half: null, status: "aprobada", typeId: null, typeName: null },
        ],
      }),
    );
    expect(screen.queryByRole("heading", { name: "Por decidir" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Vacaciones" })).toBeNull();
    expect(screen.queryByText("Vacaciones")).toBeNull();
    expect(screen.getAllByText(/Beto Ruiz, 22 dic: ausencia, aprobada/).length).toBeGreaterThan(0);
    expect(within(screen.getByRole("list", { name: "Leyenda" })).getByText("Ausencia")).toBeTruthy();
  });

  it("reports the coverage of each área", () => {
    renderPage(data());
    expect(screen.getByText("Construcción: 1 de 2 fuera el 22 dic")).toBeTruthy();
  });

  it("approves from the dialog and refreshes the team queries", async () => {
    mocks.decide.mockResolvedValue({ ok: true, data: { id: "req-ana", status: "aprobada" } });
    const { invalidate } = renderPage(data());
    fireEvent.click(screen.getByRole("button", { name: "Aprobar solicitud de Ana Torres" }));
    const dialog = screen.getByRole("dialog");
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Aprobar" }));
    });
    expect(mocks.decide).toHaveBeenCalledWith("req-ana", "aprobada", undefined);
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith("Solicitud aprobada"));
    await waitFor(() => expect(invalidate.mock.calls.map(([f]) => f?.queryKey)).toContainEqual(["vacations", "team"]));
  });

  it("says when a first approval leaves the request in second review", async () => {
    mocks.decide.mockResolvedValue({ ok: true, data: { id: "req-ana", status: "en_segunda_revision" } });
    renderPage(data({ queue: [{ ...queueItem, sendsToSecondLevel: true }] }));
    expect(screen.getByText("Pasará a segunda revisión")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aprobar solicitud de Ana Torres" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Aprobar" }));
    });
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith("Aprobada, queda en segunda revisión"));
  });

  it("requires a note to reject", async () => {
    mocks.decide.mockResolvedValue({ ok: true, data: { id: "req-ana", status: "rechazada" } });
    renderPage(data());
    fireEvent.click(screen.getByRole("button", { name: "Rechazar solicitud de Ana Torres" }));
    const dialog = screen.getByRole("dialog");
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Rechazar" }));
    });
    expect(mocks.decide).not.toHaveBeenCalled();
    expect(within(dialog).getByText("Escribe el motivo del rechazo.")).toBeTruthy();

    fireEvent.change(within(dialog).getByLabelText("Motivo del rechazo"), { target: { value: "Cierre de obra" } });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Rechazar" }));
    });
    expect(mocks.decide).toHaveBeenCalledWith("req-ana", "rechazada", "Cierre de obra");
  });

  it("does not offer a decision the viewer cannot make", () => {
    renderPage(data({ queue: [{ ...queueItem, canDecide: false, level: 2, status: "en_segunda_revision", firstDeciderName: "Carla" }] }));
    expect(screen.queryByRole("button", { name: "Aprobar solicitud de Ana Torres" })).toBeNull();
    expect(screen.getByText("Otra persona debe dar la segunda aprobación.")).toBeTruthy();
    expect(screen.getByText("Aprobó primero Carla. Falta la segunda aprobación.")).toBeTruthy();
  });
});
