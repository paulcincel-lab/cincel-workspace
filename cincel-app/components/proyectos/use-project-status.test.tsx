// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";

const toastMock = vi.hoisted(() => {
  const fn = vi.fn() as ReturnType<typeof vi.fn> & { error: ReturnType<typeof vi.fn>; success: ReturnType<typeof vi.fn> };
  fn.error = vi.fn();
  fn.success = vi.fn();
  return fn;
});
vi.mock("sonner", () => ({ toast: toastMock }));
vi.mock("@/lib/actions/projects-actions", () => ({ setProjectStatusAction: vi.fn() }));
vi.mock("@/lib/proyectos-v2/flags", () => ({ PROYECTOS_SECCIONES_ENABLED: true }));

import { setProjectStatusAction } from "@/lib/actions/projects-actions";
import type { ProyectosPageData } from "@/lib/loaders/proyectos";
import { qk } from "@/lib/query/keys";
import { createTestQueryClient } from "@/lib/query/test-utils";
import type { ProjectListItem } from "@/lib/types/core";
import type { SectionCounts } from "@/lib/types/proyectos-v2";

import {
  PROJECT_FINISH_LABEL,
  PROJECT_PAUSE_LABEL,
  PROJECT_RESUME_LABEL,
  applyStatusToCounts,
  applyStatusToList,
  statusActionsFor,
  useProjectStatusActions,
} from "./use-project-status";

const PROJECTS = [
  { id: "p1", name: "Casa Roble", status: "activo" },
  { id: "p2", name: "Torre Norte", status: "pausado" },
] as unknown as ProjectListItem[];

const LIST = {
  projects: PROJECTS,
  portfolio: [{ projectId: "p1" }, { projectId: "p2" }],
} as unknown as ProyectosPageData;

const COUNTS: SectionCounts = { prospectos: 2, en_proceso: 2, terminados: 5, en_pausa: 0, total: 7 };

function Harness({ canEdit = true }: { canEdit?: boolean }) {
  const status = useProjectStatusActions(PROJECTS, canEdit);
  return (
    <>
      {["p1", "p2", "nope"].map((id) => (
        <div key={id} data-testid={id}>
          {status.rowActions(id).map((a) => (
            <button key={`${id}-${a.id}`} type="button" onClick={a.onSelect}>
              {id}: {a.label}
            </button>
          ))}
        </div>
      ))}
    </>
  );
}

function renderHarness(client: QueryClient, canEdit = true) {
  return render(
    <QueryClientProvider client={client}>
      <Harness canEdit={canEdit} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("status patches", () => {
  it("terminar takes the project out of the list and moves one count to Terminados", () => {
    const list = applyStatusToList(LIST, { id: "p1", change: "terminar" });
    expect(list.projects.map((p) => p.id)).toEqual(["p2"]);
    expect(list.portfolio).toEqual([{ projectId: "p2" }]);
    expect(applyStatusToCounts(COUNTS, "terminar")).toEqual({ prospectos: 2, en_proceso: 1, terminados: 6, en_pausa: 0, total: 7 });
  });

  it("pausar and reanudar flip the status and leave the counts alone", () => {
    expect(applyStatusToList(LIST, { id: "p1", change: "pausar" }).projects[0].status).toBe("pausado");
    expect(applyStatusToList(LIST, { id: "p2", change: "reanudar" }).projects[1].status).toBe("activo");
    expect(applyStatusToCounts(COUNTS, "pausar")).toBe(COUNTS);
  });

  it("offers Pausar for an active project, Reanudar for a paused one, and always Marcar como terminado", () => {
    expect(statusActionsFor("activo", () => undefined).map((a) => a.label)).toEqual([PROJECT_PAUSE_LABEL, PROJECT_FINISH_LABEL]);
    expect(statusActionsFor("pausado", () => undefined).map((a) => a.label)).toEqual([PROJECT_RESUME_LABEL, PROJECT_FINISH_LABEL]);
    expect(statusActionsFor("completado", () => undefined)).toEqual([]);
  });
});

describe("useProjectStatusActions", () => {
  it("offers nothing without edit rights or for an unknown project", () => {
    renderHarness(createTestQueryClient(), false);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("updates the list and the counts at once, then confirms with a toast", async () => {
    const client = createTestQueryClient();
    client.setQueryData(qk.proyectos.list(), LIST);
    client.setQueryData(qk.proyectos.counts(), COUNTS);
    vi.mocked(setProjectStatusAction).mockResolvedValue({ ok: true, data: { id: "p1", status: "completado" } });
    renderHarness(client);

    act(() => screen.getByRole("button", { name: `p1: ${PROJECT_FINISH_LABEL}` }).click());

    await waitFor(() =>
      expect(client.getQueryData<ProyectosPageData>(qk.proyectos.list())!.projects.map((p) => p.id)).toEqual(["p2"]),
    );
    expect(client.getQueryData<SectionCounts>(qk.proyectos.counts())).toEqual({ prospectos: 2, en_proceso: 1, terminados: 6, en_pausa: 0, total: 7 });
    expect(setProjectStatusAction).toHaveBeenCalledWith({ id: "p1", change: "terminar" });
    await waitFor(() => expect(toastMock.success).toHaveBeenCalledWith("Proyecto marcado como terminado"));
  });

  it("rolls the list and the counts back with an error toast when the server refuses", async () => {
    const client = createTestQueryClient();
    client.setQueryData(qk.proyectos.list(), LIST);
    client.setQueryData(qk.proyectos.counts(), COUNTS);
    vi.mocked(setProjectStatusAction).mockResolvedValue({ ok: false, error: "FORBIDDEN: status" });
    renderHarness(client);

    act(() => screen.getByRole("button", { name: `p1: ${PROJECT_FINISH_LABEL}` }).click());

    await waitFor(() => expect(toastMock.error).toHaveBeenCalled());
    await waitFor(() => expect(client.getQueryData<ProyectosPageData>(qk.proyectos.list())!.projects.map((p) => p.id)).toEqual(["p1", "p2"]));
    expect(client.getQueryData<SectionCounts>(qk.proyectos.counts())).toEqual(COUNTS);
  });
});
