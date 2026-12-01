// @vitest-environment happy-dom
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PROSPECTOS_LOAD_FILTERS } from "@/lib/proyectos-v2/prospectos";
import { qk } from "@/lib/query/keys";
import { createTestQueryClient } from "@/lib/query/test-utils";
import { resetProspectosUi } from "@/lib/stores/prospectos-ui-store";
import type { ProspectRow, ProspectosPageData } from "@/lib/types/proyectos-v2";

const actions = vi.hoisted(() => ({
  createProspectAction: vi.fn(),
  updateProspectAction: vi.fn(),
  deleteProspectAction: vi.fn(),
  restoreProspectAction: vi.fn(),
  promoteProspectAction: vi.fn(),
}));
vi.mock("@/lib/actions/prospects-actions", () => actions);
vi.mock("@/lib/settings/use-general-settings", () => ({ useGeneralSettings: () => ({ regional: { timeZone: "America/Mexico_City" } }) }));
const toastFn = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastFn }));

import { useProspectMutations } from "./use-prospect-mutations";

function row(id: string, over: Partial<ProspectRow> = {}): ProspectRow {
  return {
    id,
    name: `Prospecto ${id}`,
    stage: "en_revision",
    estimatedValueMxn: 1000,
    nextStepOn: null,
    nextStepNote: null,
    projectKind: null,
    scope: null,
    clientId: null,
    clientName: null,
    coverUrl: null,
    managerId: null,
    managerName: null,
    lastActivityAt: null,
    lastActivityText: null,
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-11-01T00:00:00Z",
    ...over,
  };
}

const KEY = qk.proyectos.prospectos(PROSPECTOS_LOAD_FILTERS);

function setup(rows: ProspectRow[]) {
  const client = createTestQueryClient();
  const data: ProspectosPageData = {
    rows,
    kpis: {
      count: rows.length,
      potentialValueMxn: rows.reduce((n, r) => n + (r.estimatedValueMxn ?? 0), 0),
      byStage: { en_revision: rows.length, propuesta_enviada: 0, seguimiento: 0 },
      followUpsDue: 0,
      weeklyValueMxn: [],
    },
  };
  client.setQueryData(KEY, data);
  // The settle invalidation must not refetch with no query function.
  client.setQueryDefaults(KEY, { queryFn: () => data });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook(() => useProspectMutations(), { wrapper });
  const cached = () => client.getQueryData<ProspectosPageData>(KEY)!;
  return { client, hook, cached };
}

beforeEach(() => resetProspectosUi());
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("useProspectMutations", () => {
  it("add: the row is in the cache before the server answers, counts and value included, then the real row replaces it", async () => {
    let resolve!: (v: unknown) => void;
    actions.createProspectAction.mockReturnValue(new Promise((r) => (resolve = r)));
    const { hook, cached } = setup([row("a")]);
    act(() => {
      hook.result.current.create.mutate({ tempId: "tmp-1", name: "Casa nueva", client: null, estimatedValueMxn: 500 });
    });
    await waitFor(() => expect(cached().rows[0]?.id).toBe("tmp-1"));
    expect(cached().kpis.count).toBe(2);
    expect(cached().kpis.potentialValueMxn).toBe(1500);
    await act(async () => resolve({ ok: true, data: row("real-1", { name: "Casa nueva", estimatedValueMxn: 500 }) }));
    await waitFor(() => expect(cached().rows.map((r) => r.id)).toEqual(["real-1", "a"]));
  });

  it("add: a refused create rolls the cache back and shows the error", async () => {
    actions.createProspectAction.mockResolvedValue({ ok: false, error: "FORBIDDEN" });
    const { hook, cached } = setup([row("a")]);
    await act(async () => {
      await hook.result.current.create.mutateAsync({ tempId: "tmp-1", name: "Casa", client: null, estimatedValueMxn: null }).catch(() => undefined);
    });
    expect(cached().rows.map((r) => r.id)).toEqual(["a"]);
    expect(cached().kpis.count).toBe(1);
    expect(toastFn.error).toHaveBeenCalled();
  });

  it("delete removes the row at once, offers Deshacer for 6 s and undo restores it in place", async () => {
    actions.deleteProspectAction.mockResolvedValue({ ok: true, data: { id: "b" } });
    actions.restoreProspectAction.mockResolvedValue({ ok: true, data: { id: "b" } });
    const rows = [row("a"), row("b", { estimatedValueMxn: 250 }), row("c")];
    const { hook, cached } = setup(rows);
    act(() => hook.result.current.removeWithUndo(rows[1]!, 1));
    await waitFor(() => expect(cached().rows.map((r) => r.id)).toEqual(["a", "c"]));
    expect(cached().kpis.potentialValueMxn).toBe(2000);
    await waitFor(() => expect(toastFn).toHaveBeenCalledWith("Prospecto borrado", expect.objectContaining({ duration: 6000 })));
    const options = toastFn.mock.calls[0]![1] as { action: { label: string; onClick(): void } };
    expect(options.action.label).toBe("Deshacer");
    act(() => options.action.onClick());
    await waitFor(() => expect(cached().rows.map((r) => r.id)).toEqual(["a", "b", "c"]));
    expect(cached().kpis.potentialValueMxn).toBe(2250);
    expect(actions.restoreProspectAction).toHaveBeenCalledWith({ id: "b" });
  });

  it("delete: a refused delete puts the row back and offers no undo", async () => {
    actions.deleteProspectAction.mockResolvedValue({ ok: false, error: "FORBIDDEN" });
    const rows = [row("a"), row("b")];
    const { hook, cached } = setup(rows);
    act(() => hook.result.current.removeWithUndo(rows[1]!, 1));
    await waitFor(() => expect(toastFn.error).toHaveBeenCalled());
    expect(cached().rows.map((r) => r.id)).toEqual(["a", "b"]);
    expect(toastFn).not.toHaveBeenCalled();
  });

  it("update: the stage change moves the counts, and a refusal restores them", async () => {
    actions.updateProspectAction.mockResolvedValue({ ok: false, error: "FORBIDDEN" });
    const { hook, cached } = setup([row("a")]);
    await act(async () => {
      await hook.result.current.update.mutateAsync({ id: "a", patch: { stage: "seguimiento" } }).catch(() => undefined);
    });
    expect(cached().rows[0]?.stage).toBe("en_revision");
    expect(cached().kpis.byStage.seguimiento).toBe(0);
  });

  it("promote: the row leaves Prospectos at once and the portfolio is invalidated", async () => {
    actions.promoteProspectAction.mockResolvedValue({ ok: true, data: { id: "a" } });
    const { hook, cached, client } = setup([row("a"), row("b")]);
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await act(async () => {
      await hook.result.current.promote.mutateAsync({ id: "a", flowId: undefined });
    });
    expect(cached().rows.map((r) => r.id)).toEqual(["b"]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: qk.proyectos.list() });
  });
});
