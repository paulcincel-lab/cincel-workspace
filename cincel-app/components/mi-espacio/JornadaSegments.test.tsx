// @vitest-environment happy-dom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { qk } from "@/lib/query/keys";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import { localDate } from "@/lib/time-tracking/local-time";
import type { TodayStatus } from "@/lib/types/redesign";
import type { MyDaySegments, WorkLocationPickerData } from "@/lib/types/work-location";

const actions = vi.hoisted(() => ({
  fetchMyTodayAction: vi.fn(),
  fetchMySegmentsAction: vi.fn(),
  fetchWorkLocationPickerAction: vi.fn(),
  correctSegmentAction: vi.fn(),
}));
vi.mock("@/lib/actions/time-tracking-actions", () => actions);

const flags = vi.hoisted(() => ({
  IMPLEMENTED: { fetchMySegmentsAction: true, correctSegmentAction: true } as Record<string, boolean>,
}));
vi.mock("@/lib/actions/time-tracking-actions.flags", () => flags);
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

import { JornadaSegments } from "./JornadaSegments";

const TODAY = localDate(new Date());

const STATUS: TodayStatus = {
  state: "on",
  startedAt: "2026-12-01T15:00:00.000Z",
  workedSeconds: 3600,
  required: false,
  promptAtLogin: false,
  enabled: true,
  requiredFrom: null,
  hoursPerDay: 8,
};

const PICKER: WorkLocationPickerData = {
  ask: "siempre",
  allowChange: true,
  verifyEnabled: true,
  verifyRequired: false,
  sites: [],
  projects: [{ id: "p-1", name: "Casa Lomas" }],
  defaultChoice: null,
};

const DAY: MyDaySegments = {
  date: TODAY,
  entries: [
    {
      entryId: "e1",
      startedAt: "2026-12-01T15:00:00.000Z",
      endedAt: null,
      segments: [
        {
          id: "s1",
          timeEntryId: "e1",
          startedAt: "2026-12-01T15:00:00.000Z",
          endedAt: "2026-12-01T19:00:00.000Z",
          locationKind: "oficina",
          siteId: "site-1",
          projectId: null,
          otherLabel: null,
          verification: "dentro",
          source: "login",
          siteName: "Sede Centro",
          projectName: null,
        },
        {
          id: "s2",
          timeEntryId: "e1",
          startedAt: "2026-12-01T19:00:00.000Z",
          endedAt: null,
          locationKind: "home_office",
          siteId: null,
          projectId: null,
          otherLabel: null,
          verification: "sin_verificar",
          source: "sidebar",
          siteName: null,
          projectName: null,
        },
      ],
    },
  ],
};

function render(today: TodayStatus = STATUS) {
  const client = createTestQueryClient();
  client.setQueryData(qk.me.today(), today);
  client.setQueryData(qk.horario.segments(TODAY), DAY);
  client.setQueryData(qk.horario.picker(), PICKER);
  return renderWithQueryClient(<JornadaSegments />, { client });
}

beforeEach(() => {
  for (const fn of Object.values(actions)) fn.mockReset();
  flags.IMPLEMENTED.fetchMySegmentsAction = true;
  flags.IMPLEMENTED.correctSegmentAction = true;
});
afterEach(cleanup);

describe("JornadaSegments", () => {
  it("lists the person's segments with place, source and the browser check result", () => {
    render();
    const region = screen.getByRole("region", { name: "Tu jornada por ubicación" });
    expect(region.textContent).toContain("Oficina · Sede Centro");
    expect(region.textContent).toContain("Home office");
    expect(region.textContent).toContain("En el sitio");
    expect(region.textContent).toContain("Al iniciar sesión");
    expect(region.textContent).toContain("en curso");
    expect(region.textContent).not.toContain("Fuera del sitio");
  });

  it("is not there when time tracking does not apply or the actions are stubs", () => {
    const { container } = render({ ...STATUS, enabled: false });
    expect(container.innerHTML).toBe("");
    cleanup();
    flags.IMPLEMENTED.correctSegmentAction = false;
    expect(render().container.innerHTML).toBe("");
  });

  it("corrects a segment through the picker", async () => {
    actions.correctSegmentAction.mockResolvedValue({ ok: true, data: DAY.entries[0].segments[1] });
    render();
    fireEvent.click(screen.getAllByRole("button", { name: "Corregir" })[1]);
    expect(await screen.findByText("Corregir ubicación")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Otro" }));
    fireEvent.change(screen.getByPlaceholderText("Visita a proveedor"), { target: { value: "Visita a proveedor" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(actions.correctSegmentAction).toHaveBeenCalledWith({
        segmentId: "s2",
        location: expect.objectContaining({ kind: "otro", otherLabel: "Visita a proveedor" }),
      }),
    );
  });
});
