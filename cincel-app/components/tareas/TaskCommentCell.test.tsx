import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/tareas",
  useSearchParams: () => new URLSearchParams("vista=lista"),
}));

import { TaskCommentCell, commentCountLabel, taskCommentSearch } from "./TaskCommentCell";
import { taskSheetSearch } from "./TaskSheet";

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
    render(<TaskCommentCell taskId="t1" last={LAST} count={1} />);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/tareas?vista=lista&tarea=t1&comentar=1");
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
