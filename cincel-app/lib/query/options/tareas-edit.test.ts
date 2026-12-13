import { QueryObserver } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  getTaskSheetData: vi.fn(),
  getTaskCellCatalogs: vi.fn(),
  getTareasStartSlotData: vi.fn(),
  searchProjectTasksAction: vi.fn(),
}));
vi.mock("@/lib/actions/page-data/tareas-actions", () => actions);
vi.mock("@/lib/actions/tasks-actions", () => ({ listSubtasksAction: vi.fn(), listTaskDependenciesAction: vi.fn() }));
vi.mock("@/lib/actions/etapa-start-actions", () => ({ previewStartEtapaAction: vi.fn() }));
vi.mock("@/lib/actions/workflows-actions", () => ({ fetchWorkflowAction: vi.fn() }));

import { qk } from "@/lib/query/keys";
import { createTestQueryClient } from "@/lib/query/test-utils";
import type { HistoryEvent, TaskListRow } from "@/lib/types/core";

import {
  findTaskPlaceholder,
  patchTaskCommentCaches,
  refreshTareasAfterEdit,
  subtaskCreateInvalidations,
  taskAssignInvalidations,
  taskDeleteInvalidations,
  taskDependenciesOptions,
  taskPatchAffectsCounts,
  taskSheetOptions,
  taskSheetSkips,
  taskStatusInvalidations,
  taskSubtasksOptions,
  taskUpdateInvalidations,
  tareasListKeysHolding,
  TASK_SHEET_GC_MS,
  TASK_SHEET_STALE_MS,
} from "./tareas";

const json = (keys: readonly unknown[]) => keys.map((k) => JSON.stringify(k));

function row(id: string, extra: Partial<TaskListRow> = {}): TaskListRow {
  return {
    id,
    title: `Tarea ${id}`,
    status: "pendiente",
    priority: "media",
    projectId: "p1",
    workflowId: "w1",
    customStatus: null,
    project: { id: "p1", name: "Casa", clientName: null },
    workflow: null,
    phase: null,
    space: null,
    manager: { id: "s1", name: "Ana" },
    support: [],
    commitmentDate: "2026-12-20",
    reviewDate: null,
    subtaskCount: 0,
    subtaskDone: 0,
    commentCount: 0,
    lastComment: null,
    ...extra,
  } as unknown as TaskListRow;
}

const GROUP_A = { etapa: "diseno", proyecto: null, responsable: null, estado: null, q: null };
const GROUP_B = { etapa: "construccion", proyecto: null, responsable: null, estado: null, q: null };
const pages = (...rows: TaskListRow[]) => ({ pages: [{ rows, nextCursor: null, total: rows.length }], pageParams: [null] });

beforeEach(() => {
  for (const fn of Object.values(actions)) fn.mockReset();
});

describe("edit invalidation sets (#1314)", () => {
  it("none of the edit sets refetch the first-page bundle or the dead project tab key", () => {
    const sets = [
      taskUpdateInvalidations("p1"),
      taskStatusInvalidations("p1"),
      taskAssignInvalidations(),
      subtaskCreateInvalidations("t1"),
    ];
    for (const keys of sets) {
      const text = json(keys);
      expect(text).not.toContain(JSON.stringify(["tareas", "page"]));
      expect(text).not.toContain(JSON.stringify(["tareas"]));
      expect(text).not.toContain(JSON.stringify(qk.proyectos.tab("p1", "tareas")));
    }
    expect(json(taskDeleteInvalidations("p1"))).not.toContain(JSON.stringify(qk.proyectos.tab("p1", "tareas")));
  });

  it("an update invalidates lista, tablero, facets, trend, by-project, summary, Inicio and my tasks", () => {
    expect(json(taskUpdateInvalidations())).toEqual(
      json([
        ["tareas", "list"],
        ["tareas", "board"],
        ["tareas", "facets"],
        ["tareas", "trend"],
        ["tareas", "by-project"],
        ["tareas", "summary"],
        qk.inicio(),
        qk.me.tasks(),
      ]),
    );
  });

  it("a new subtask invalidates its parent's subtasks and the views that count them, not every Tareas key", () => {
    const keys = subtaskCreateInvalidations("t1");
    expect(json(keys)).toContain(JSON.stringify(qk.tasks.subtasks("t1")));
    expect(json(keys)).not.toContain(JSON.stringify(["tareas", "trend"]));
    expect(keys).toHaveLength(8);
  });

  it("only count-feeding fields count as a counts change", () => {
    expect(taskPatchAffectsCounts({ status: "completado" })).toBe(true);
    expect(taskPatchAffectsCounts({ workflowId: "w2" })).toBe(true);
    expect(taskPatchAffectsCounts({ title: "x", priority: "alta", notes: "y" })).toBe(false);
  });
});

describe("refreshTareasAfterEdit (#1314)", () => {
  it("marks every view stale but refetches only the group that holds the row, plus the summary", async () => {
    const client = createTestQueryClient();
    const calls: Record<string, number> = {};
    const observe = (key: readonly unknown[], data: unknown) => {
      client.setQueryData(key, data);
      return new QueryObserver(client, {
        queryKey: key,
        queryFn: async () => {
          calls[JSON.stringify(key)] = (calls[JSON.stringify(key)] ?? 0) + 1;
          return data;
        },
        staleTime: 60_000,
      }).subscribe(() => undefined);
    };
    const unsubs = [
      observe(qk.tareas.list(GROUP_A), pages(row("t1"))),
      observe(qk.tareas.list(GROUP_B), pages(row("t2"))),
      observe(qk.tareas.summary(GROUP_A), { total: 2 }),
      observe(qk.tareas.facets(GROUP_A), { total: 2 }),
    ];

    refreshTareasAfterEdit(client, { taskId: "t1", countsChanged: false });
    await vi.waitFor(() => expect(calls[JSON.stringify(qk.tareas.list(GROUP_A))]).toBe(1));

    expect(calls[JSON.stringify(qk.tareas.list(GROUP_B))]).toBeUndefined();
    expect(calls[JSON.stringify(qk.tareas.facets(GROUP_A))]).toBeUndefined();
    expect(calls[JSON.stringify(qk.tareas.summary(GROUP_A))]).toBe(1);
    // The groups it did not refetch are stale, so they reload when shown again.
    expect(client.getQueryState(qk.tareas.list(GROUP_B))?.isInvalidated).toBe(true);
    expect(client.getQueryState(qk.tareas.facets(GROUP_A))?.isInvalidated).toBe(true);
    unsubs.forEach((u) => u());
  });

  it("refetches both groups of an etapa move and the facets when the counts change", async () => {
    const client = createTestQueryClient();
    const calls: Record<string, number> = {};
    const observe = (key: readonly unknown[], data: unknown) => {
      client.setQueryData(key, data);
      return new QueryObserver(client, {
        queryKey: key,
        queryFn: async () => {
          calls[JSON.stringify(key)] = (calls[JSON.stringify(key)] ?? 0) + 1;
          return data;
        },
        staleTime: 60_000,
      }).subscribe(() => undefined);
    };
    // The row was moved to B optimistically; A (its old group) is remembered as a holder.
    const unsubs = [
      observe(qk.tareas.list(GROUP_A), pages()),
      observe(qk.tareas.list(GROUP_B), pages(row("t1"))),
      observe(qk.tareas.facets(GROUP_A), { total: 1 }),
    ];
    refreshTareasAfterEdit(client, { taskId: "t1", holders: [qk.tareas.list(GROUP_A)], countsChanged: true });
    await vi.waitFor(() => expect(calls[JSON.stringify(qk.tareas.facets(GROUP_A))]).toBe(1));
    expect(calls[JSON.stringify(qk.tareas.list(GROUP_A))]).toBe(1);
    expect(calls[JSON.stringify(qk.tareas.list(GROUP_B))]).toBe(1);
    unsubs.forEach((u) => u());
  });

  it("finds the list keys that hold a task", () => {
    const client = createTestQueryClient();
    client.setQueryData(qk.tareas.list(GROUP_A), pages(row("t1")));
    client.setQueryData(qk.tareas.list(GROUP_B), pages(row("t2")));
    expect(tareasListKeysHolding(client, "t1")).toEqual([qk.tareas.list(GROUP_A)]);
  });
});

describe("patchTaskCommentCaches (#1314)", () => {
  const event: HistoryEvent = {
    id: "h1",
    entity: "task",
    entityId: "t1",
    kind: "comentario",
    actor: { id: "s1", name: "Ana" },
    field: null,
    beforeValue: null,
    afterValue: null,
    comment: "Listo para revisión",
    eventAt: "2026-12-13T10:00:00.000Z",
  };

  it("writes the comment into the row's Comentarios cell without touching other rows or refetching", () => {
    const client = createTestQueryClient();
    client.setQueryData(qk.tareas.list(GROUP_A), pages(row("t1", { commentCount: 2 }), row("t2")));
    client.setQueryData(qk.tareas.board(GROUP_A), {
      columns: { pendiente: { rows: [row("t1")], total: 1, nextCursor: null } },
      statuses: [],
    });
    patchTaskCommentCaches(client, event);

    const list = client.getQueryData<ReturnType<typeof pages>>(qk.tareas.list(GROUP_A));
    const [t1, t2] = list!.pages[0].rows;
    expect(t1.commentCount).toBe(3);
    expect(t1.lastComment).toEqual({ text: "Listo para revisión", at: event.eventAt, authorName: "Ana" });
    expect(t2.lastComment).toBeNull();
    const board = client.getQueryData<{ columns: Record<string, { rows: TaskListRow[] }> }>(qk.tareas.board(GROUP_A));
    expect(board!.columns.pendiente.rows[0].lastComment?.text).toBe("Listo para revisión");
    expect(client.getQueryState(qk.tareas.list(GROUP_A))?.isInvalidated).toBe(false);
  });
});

describe("task sheet options (#1315)", () => {
  it("keeps a sheet fresh for about 3 minutes and cached for 15", () => {
    const options = taskSheetOptions("t1");
    expect(options.staleTime).toBe(TASK_SHEET_STALE_MS);
    expect(options.gcTime).toBe(TASK_SHEET_GC_MS);
    expect(TASK_SHEET_STALE_MS).toBe(3 * 60_000);
    expect(TASK_SHEET_GC_MS).toBe(15 * 60_000);
  });

  it("does not refetch subtasks and dependencies on mount: the sheet payload seeds them", () => {
    expect(taskSubtasksOptions("t1").refetchOnMount).toBe(false);
    expect(taskDependenciesOptions("t1").refetchOnMount).toBe(false);
  });

  it("seeds the import data and asks only for the catalogs the client lacks", async () => {
    const client = createTestQueryClient();
    const imported = { source: "monday", importedAt: "2026-10-01T00:00:00.000Z", data: {} };
    actions.getTaskSheetData.mockResolvedValue({
      task: { id: "t1", kind: "workflow", workflowId: null, projectId: "p1" },
      assignable: [],
      spaces: [],
      phases: [],
      subtasks: [],
      dependencies: { dependsOn: [], blocks: [] },
      importData: imported,
    });
    client.setQueryData(qk.catalog.taskStatuses(), []);
    expect(taskSheetSkips(client)).toEqual(["statuses"]);
    await client.fetchQuery(taskSheetOptions("t1"));
    expect(actions.getTaskSheetData).toHaveBeenCalledWith({ id: "t1", skip: ["statuses"] });
    expect(client.getQueryData(qk.importData("task", "t1"))).toEqual(imported);
    // Skipped catalogs are not overwritten.
    expect(client.getQueryData(qk.catalog.taskStatuses())).toEqual([]);
  });

  it("builds the placeholder from the row any loaded list holds", () => {
    const client = createTestQueryClient();
    expect(findTaskPlaceholder(client, "t1")).toBeUndefined();
    client.setQueryData(qk.tareas.list(GROUP_A), pages(row("t1")));
    const placeholder = findTaskPlaceholder(client, "t1");
    expect(placeholder?.title).toBe("Tarea t1");
    expect(placeholder?.history).toEqual([]);
    expect(placeholder?.attachments).toEqual([]);
    expect(placeholder?.notes).toBeNull();
  });
});
