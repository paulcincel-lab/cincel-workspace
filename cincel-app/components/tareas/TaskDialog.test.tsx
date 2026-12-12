// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";

import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";

const nav = vi.hoisted(() => ({ search: "" }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/tareas",
  useSearchParams: () => new URLSearchParams(nav.search),
}));

vi.mock("@/components/patterns/FormSheet", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/patterns/FormSheet")>();
  const { FormSheetDouble } = await import("./task-sheet.fixtures");
  return { ...actual, FormSheet: FormSheetDouble };
});

// Loading goes through the seeded query cache; only the page-data call is observed.
vi.mock("@/lib/actions/page-data/tareas-actions", () => ({
  getTaskSheetData: vi.fn(),
  searchProjectTasksAction: vi.fn(async () => []),
  getTareasCalendarData: vi.fn(),
  getTareasStartSlotData: vi.fn(),
}));
vi.mock("@/lib/actions/page-data/catalog-actions", () => ({
  fetchCatalogProjectOptions: vi.fn(async () => []),
  fetchCatalogWorkflows: vi.fn(async () => []),
  fetchCatalogTaskStatuses: vi.fn(async () => []),
  fetchCatalogStaff: vi.fn(async () => []),
  fetchCatalogAssignableStaff: vi.fn(async () => []),
  fetchCatalogProjectSpaces: vi.fn(async () => []),
  fetchCatalogContacts: vi.fn(async () => []),
}));
vi.mock("@/lib/actions/tasks-actions", () => ({
  updateTaskAction: vi.fn(),
  setTaskStatusAction: vi.fn(),
  setTaskCustomStatusAction: vi.fn(),
  assignTaskAction: vi.fn(),
  addTaskCommentAction: vi.fn(),
  addTaskAttachmentAction: vi.fn(),
  createSubtaskAction: vi.fn(),
  listSubtasksAction: vi.fn(async () => []),
  listTaskDependenciesAction: vi.fn(async () => ({ dependsOn: [], blocks: [] })),
  addTaskDependencyAction: vi.fn(),
  removeTaskDependencyAction: vi.fn(),
}));
vi.mock("@/lib/actions/calendario-actions", () => ({ setTaskEstimatedHoursAction: vi.fn() }));
vi.mock("@/lib/actions/workflows-actions", () => ({ fetchWorkflowAction: vi.fn(async () => null) }));
vi.mock("@/lib/actions/etapa-start-actions", () => ({ previewStartEtapaAction: vi.fn() }));
vi.mock("@/lib/actions/import-actions", () => ({ getImportDataAction: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/auth/permissions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/permissions")>();
  return {
    ...actual,
    resolveActivitiesCapabilities: () => ({
      canViewActivities: true,
      canCreateActivity: true,
      canChangeResponsible: true,
      canDeleteActivity: false,
      canReorderPhases: false,
      canExportData: false,
      statusScope: "all",
    }),
  };
});
vi.mock("@/lib/actions/task-open-mode-actions", () => ({
  fetchMyTaskOpenModeAction: vi.fn(async () => ({ mode: "panel", own: null, orgDefault: "panel", canMakeDefault: false })),
  setMyTaskOpenModeAction: vi.fn(),
  setOrgTaskOpenModeDefaultAction: vi.fn(),
}));

import { qk } from "@/lib/query/keys";
import { seedTaskSheet } from "@/lib/query/options/tareas";
import type { TaskOpenModeState } from "@/lib/tareas/task-open-mode";
import type { TaskSheetData } from "@/lib/types/task-sheet";
import type { TaskOpenMode } from "@/lib/types/redesign";
import { seedSessionUser } from "@/tests/helpers/session-user";

import { TaskDialog, TaskSheetRoute } from "./TaskSheet";
import { makeSheetData, makeTask } from "./task-sheet.fixtures";

/**
 * "Ventana emergente" (#1302): the task in a centered dialog, and the route
 * that picks it from "Abrir tareas" (#1301).
 */

function seededClient(mode?: TaskOpenMode, data: TaskSheetData = makeSheetData()): QueryClient {
  const client = createTestQueryClient();
  seedTaskSheet(client, data);
  client.setQueryData(qk.tasks.detail(data.task.id), data.task);
  client.setQueryData(qk.tasks.subtasks(data.task.id), []);
  client.setQueryData(qk.tasks.dependencies(data.task.id), { dependsOn: [], blocks: [] });
  if (mode) {
    const state: TaskOpenModeState = { mode, own: null, orgDefault: mode, canMakeDefault: false };
    client.setQueryData(qk.me.taskOpenMode(), state);
  }
  return client;
}

let replaceState: { mock: { calls: unknown[][] } };

beforeEach(() => {
  seedSessionUser({ member: { id: "s-1", name: "Ana López" } });
  nav.search = "";
  replaceState = vi.spyOn(window.history, "replaceState").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.mocked(window.history.replaceState).mockRestore();
});

describe("TaskDialog", () => {
  it("shows the detail on the left and the Comentarios and Actividad tabs on the right", async () => {
    renderWithQueryClient(<TaskDialog taskId="t-1" onClose={() => undefined} />, { client: seededClient() });
    await screen.findByDisplayValue("Planos de conjunto");

    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector('[data-slot="task-dialog"]')).not.toBeNull();
    expect(dialog.querySelector('[data-slot="task-sheet"]')).toBeNull();
    const detail = dialog.querySelector('[data-slot="task-dialog-detail"]') as HTMLElement;
    expect(detail.textContent).toContain("Responsable");
    expect(detail.textContent).toContain("Prioridad");
    expect(detail.textContent).toContain("Adjuntos");
    expect(screen.getByLabelText("Descripción")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Comentarios/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Actividad" })).toBeTruthy();
    expect(screen.getByLabelText("Comentario")).toBeTruthy();
  });
});

describe("TaskSheetRoute picks the layout from Abrir tareas", () => {
  it("opens the side panel by default and the dialog for Ventana emergente", async () => {
    nav.search = "tarea=t-1";
    renderWithQueryClient(<TaskSheetRoute />, { client: seededClient("panel") });
    await screen.findByDisplayValue("Planos de conjunto");
    expect(document.querySelector('[data-slot="task-sheet"]')).not.toBeNull();
    expect(document.querySelector('[data-slot="task-dialog"]')).toBeNull();
    cleanup();

    renderWithQueryClient(<TaskSheetRoute />, { client: seededClient("ventana") });
    await screen.findByDisplayValue("Planos de conjunto");
    expect(document.querySelector('[data-slot="task-dialog"]')).not.toBeNull();
    expect(document.querySelector('[data-slot="task-sheet"]')).toBeNull();
  });

  it("with comentar=1 the dialog focuses the comment box", async () => {
    nav.search = "tarea=t-1&comentar=1";
    renderWithQueryClient(<TaskSheetRoute />, { client: seededClient("ventana") });
    const box = await screen.findByLabelText("Comentario");
    await waitFor(() => expect(document.activeElement).toBe(box));
  });

  it("closing the dialog removes tarea and comentar with history.replaceState", async () => {
    nav.search = "estilo=visual&tarea=t-1&comentar=1";
    renderWithQueryClient(<TaskSheetRoute />, { client: seededClient("ventana") });
    await screen.findByDisplayValue("Planos de conjunto");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(replaceState.mock.calls).toContainEqual([null, "", "/tareas?estilo=visual"]);
  });

  it("keeps the panel while the mode is still loading", async () => {
    nav.search = "tarea=t-1";
    renderWithQueryClient(<TaskSheetRoute />, { client: seededClient(undefined, makeSheetData(makeTask())) });
    await screen.findByDisplayValue("Planos de conjunto");
    expect(document.querySelector('[data-slot="task-sheet"]')).not.toBeNull();
  });
});
