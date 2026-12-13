import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getTaskSheetData = vi.fn();
vi.mock("@/lib/actions/page-data/tareas-actions", () => ({
  getTaskSheetData: (input: { id: string }) => getTaskSheetData(input),
  getTaskCellCatalogs: vi.fn(),
  getTareasStartSlotData: vi.fn(),
  searchProjectTasksAction: vi.fn(),
  getTareasSummary: vi.fn(),
}));

import {
  TASK_PREFETCH_IDLE_MAX,
  createTaskPrefetcher,
  isTareasRowsKey,
  isTaskSheetFresh,
  pickPrefetchIds,
  taskIdFromHref,
} from "./use-task-prefetch";
import { qk } from "@/lib/query/keys";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";

function sheetData(id: string) {
  return {
    task: { id, kind: "project", workflowId: null, projectId: "p" },
    statuses: [],
    workflows: [],
    assignable: [],
    spaces: [],
    phases: [],
    subtasks: [],
    dependencies: { dependsOn: [], blocks: [] },
  };
}

describe("taskIdFromHref", () => {
  it("reads the tarea param of a sheet link", () => {
    expect(taskIdFromHref(`/tareas?estilo=analitico&tarea=${A}&comentar=1`)).toBe(A);
    expect(taskIdFromHref(`?tarea=${B}`)).toBe(B);
  });

  it("is null without one", () => {
    expect(taskIdFromHref("/tareas?q=x")).toBeNull();
    expect(taskIdFromHref("/tareas")).toBeNull();
    expect(taskIdFromHref(null)).toBeNull();
  });
});

describe("pickPrefetchIds", () => {
  it("keeps distinct ids in order, capped, without the skipped ones", () => {
    const hrefs = [`?tarea=${A}`, `?tarea=${A}&comentar=1`, "/tareas", `?tarea=${B}`, `?tarea=${C}`];
    expect(pickPrefetchIds(hrefs, 12)).toEqual([A, B, C]);
    expect(pickPrefetchIds(hrefs, 2)).toEqual([A, B]);
    expect(pickPrefetchIds(hrefs, 12, (id) => id === B)).toEqual([A, C]);
  });
});

describe("idle prefetch trigger (#1315)", () => {
  it("prefetches at most 4 tasks", () => {
    expect(TASK_PREFETCH_IDLE_MAX).toBe(4);
  });

  it("starts after a query that carries task rows succeeds, not on other keys", () => {
    expect(isTareasRowsKey(["tareas", "list", {}])).toBe(true);
    expect(isTareasRowsKey(["tareas", "board", {}])).toBe(true);
    expect(isTareasRowsKey(["tareas", "by-project", {}])).toBe(true);
    expect(isTareasRowsKey(["tareas", "facets", {}])).toBe(false);
    expect(isTareasRowsKey(["catalog", "workflows"])).toBe(false);
  });
});

describe("createTaskPrefetcher", () => {
  let client: QueryClient;
  let resolvers: Array<() => void>;

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    resolvers = [];
    getTaskSheetData.mockReset();
    getTaskSheetData.mockImplementation(
      ({ id }: { id: string }) => new Promise((resolve) => resolvers.push(() => resolve(sheetData(id)))),
    );
  });

  afterEach(() => client.clear());

  async function finishNext() {
    resolvers.shift()?.();
    await vi.waitFor(() => expect(resolvers.length + getTaskSheetData.mock.calls.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 0));
  }

  it("fetches one sheet at a time, and seeds the subtasks and dependencies", async () => {
    const prefetcher = createTaskPrefetcher(client, () => false);
    prefetcher.queueIdle([A, B]);
    expect(getTaskSheetData).toHaveBeenCalledTimes(1);
    expect(getTaskSheetData).toHaveBeenLastCalledWith(expect.objectContaining({ id: A }));

    await finishNext();
    expect(isTaskSheetFresh(client, A)).toBe(true);
    expect(client.getQueryData(qk.tasks.subtasks(A))).toEqual([]);
    expect(client.getQueryData(qk.tasks.dependencies(A))).toEqual({ dependsOn: [], blocks: [] });
    expect(getTaskSheetData).toHaveBeenCalledTimes(2);
    expect(getTaskSheetData).toHaveBeenLastCalledWith(expect.objectContaining({ id: B }));
  });

  it("puts a hovered task next in line and skips fresh ones", async () => {
    const prefetcher = createTaskPrefetcher(client, () => false);
    prefetcher.queueIdle([A, B]);
    prefetcher.hover(C);
    await finishNext();
    expect(getTaskSheetData).toHaveBeenLastCalledWith(expect.objectContaining({ id: C }));

    await finishNext();
    prefetcher.hover(A);
    expect(getTaskSheetData).toHaveBeenLastCalledWith(expect.objectContaining({ id: B }));
    await finishNext();
    expect(getTaskSheetData).toHaveBeenCalledTimes(3);
  });

  it("pauses the idle queue while a sheet is open", async () => {
    let open = false;
    const prefetcher = createTaskPrefetcher(client, () => open);
    prefetcher.queueIdle([A, B]);
    open = true;
    await finishNext();
    expect(getTaskSheetData).toHaveBeenCalledTimes(1);

    open = false;
    prefetcher.resume();
    expect(getTaskSheetData).toHaveBeenLastCalledWith(expect.objectContaining({ id: B }));
  });
});
