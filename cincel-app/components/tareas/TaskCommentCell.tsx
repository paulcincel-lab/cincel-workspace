"use client";

import Link from "next/link";

import { Badge } from "@/components/ui/shadcn/badge";
import type { TaskLastComment } from "@/lib/types/core";
import { useTareasLocationOrNull } from "./tareas-location";

/** The Comentarios column of the Tareas tables (#1294, SOL-0001). */
export const COMMENTS_COLUMN = "comentarios";
export const COMMENTS_COLUMN_LABEL = "Comentarios";

/**
 * Search param that opens the task sheet with the comment box focused, so a
 * click on a Comentarios cell lands on the reply (`?tarea=<id>&comentar=1`).
 */
export const TASK_COMMENT_PARAM = "comentar";

const NO_AUTHOR = "Sin autor";

export function commentCountLabel(count: number): string {
  return count === 1 ? "1 comentario" : `${count} comentarios`;
}

/** The cell's plain text (search, export, the default cell): "Autor: texto", or null without comments. */
export function commentCellText(last: TaskLastComment | null | undefined): string | null {
  if (!last) return null;
  return `${last.authorName ?? NO_AUTHOR}: ${last.text}`;
}

/** `?…` of `search` with the task sheet open on `taskId`'s comment box (other params kept). */
export function taskCommentSearch(search: string | URLSearchParams, taskId: string): string {
  const next = new URLSearchParams(typeof search === "string" ? search : search.toString());
  next.set("tarea", taskId);
  next.set(TASK_COMMENT_PARAM, "1");
  return `?${next.toString()}`;
}

type TaskCommentCellProps = {
  taskId: string;
  last: TaskLastComment;
  count: number;
};

/**
 * The newest comment on one line (cut with an ellipsis; the full text is the
 * tooltip) and the comment count. A click opens the task sheet over the
 * table, with the comment box focused to reply.
 */
export function TaskCommentCell({ taskId, last, count }: TaskCommentCellProps) {
  // The list's location, not `useSearchParams`: a cell per row must not re-render on every open (#1306).
  const location = useTareasLocationOrNull();
  const href = location ? `${location.pathname}${taskCommentSearch(location.listSearch, taskId)}` : taskCommentSearch("", taskId);
  const author = last.authorName ?? NO_AUTHOR;
  return (
    <Link prefetch={false}
      href={href}
      scroll={false}
      // Shallow: the sheet opens from the URL and the table under it stays as it is.
      onNavigate={(event) => {
        event.preventDefault();
        // The URL at click time (it can hold params the list ignores, like an open sheet's).
        window.history.pushState(null, "", `${window.location.pathname}${taskCommentSearch(window.location.search, taskId)}`);
      }}
      title={`${author}: ${last.text}`}
      className="flex max-w-72 min-w-0 items-center gap-2 underline-offset-4 hover:underline"
    >
      <span className="min-w-0 truncate">
        <span className="font-medium">{author}:</span> {last.text}
      </span>
      <span className="shrink-0" aria-hidden="true">
        <Badge variant="secondary">{count}</Badge>
      </span>
      <span className="sr-only">{`, ${commentCountLabel(count)}. Abrir para responder`}</span>
    </Link>
  );
}
