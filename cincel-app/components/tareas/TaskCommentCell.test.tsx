import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ search: "vista=lista" }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/tareas",
  useSearchParams: () => new URLSearchParams(nav.search),
}));

import { TaskCommentCell, commentCountLabel, taskCommentSearch } from "./TaskCommentCell";
import { taskSheetSearch } from "./TaskSheet";
import { TareasLocationProvider, listSearchOf } from "./tareas-location";

const LAST = { text: "Ojo con el modelo antes de mandarlo al cliente", at: "2026-12-07T10:00:00.000Z", authorName: "Ana Ruiz" };

describe("TaskCommentCell (#1294)", () => {
  it("shows the newest comment with its author and the count, with the full text as tooltip", () => {
    render(<TaskCommentCell taskId="t1" last={LAST} count={3} />);
    const link = screen.getByRole("link");
    expect(link.textContent).toContain("Ana Ruiz:");
    expect(link.textContent).toContain(LAST.text);
    expect(link.getAttribute("title")).toBe(`Ana Ruiz: ${LAST.text}`);
    expect(screen.getByText(", 3 comentarios. Abrir para responder")).toBeTruthy();
  });

  it("opens the task sheet on its comment box, keeping the other params", () => {
    render(
      <TareasLocationProvider>
        <TaskCommentCell taskId="t1" last={LAST} count={1} />
      </TareasLocationProvider>,
    );
    expect(screen.getByRole("link").getAttribute("href")).toBe("/tareas?vista=lista&tarea=t1&comentar=1");
  });

  it("links from the list's location, not from an open sheet's (#1306)", () => {
    nav.search = "vista=lista&tarea=t0&comentar=1";
    try {
      render(
        <TareasLocationProvider>
          <TaskCommentCell taskId="t1" last={LAST} count={1} />
        </TareasLocationProvider>,
      );
      expect(screen.getByRole("link").getAttribute("href")).toBe("/tareas?vista=lista&tarea=t1&comentar=1");
    } finally {
      nav.search = "vista=lista";
    }
    expect(listSearchOf("a=1&tarea=x&b=2&comentar=1")).toBe("a=1&b=2");
  });

  it("counts in Spanish", () => {
    expect(commentCountLabel(1)).toBe("1 comentario");
    expect(commentCountLabel(4)).toBe("4 comentarios");
  });

  it("drops the comment-box flag when the sheet moves to another task or closes", () => {
    const open = taskCommentSearch("vista=lista", "t1");
    expect(taskSheetSearch(open, "t2")).toBe("?vista=lista&tarea=t2");
    expect(taskSheetSearch(open, null)).toBe("?vista=lista");
  });
});

describe("Tareas · Analítico Comentarios cell (#1294)", () => {
  it("renders the comment link, or a muted dash without comments", async () => {
    const { renderAnaliticoTaskCell } = await import("@/components/widgets/analitico-task-cell");
    const { analiticoRow } = await import("./tareas-analitico");
    const base = { id: "t9", title: "Tarea", subtaskCount: 0, subtaskDone: 0, priority: "media", status: "pendiente", workflow: null, phase: null, manager: null, support: [], estimatedHours: null, commitmentDate: null, deliveryDate: null, customStatus: null, parentTaskId: null } as never;
    const withComment = analiticoRow({ ...(base as object), commentCount: 2, lastComment: LAST } as never, "2026-12-07");
    expect(withComment.comentarios).toBe(`Ana Ruiz: ${LAST.text}`);
    render(<TareasLocationProvider>{renderAnaliticoTaskCell("comentarios", withComment)}</TareasLocationProvider>);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/tareas?vista=lista&tarea=t9&comentar=1");
    const none = analiticoRow({ ...(base as object), commentCount: 0, lastComment: null } as never, "2026-12-07");
    expect(none.comentarios).toBe("—");
  });
});
