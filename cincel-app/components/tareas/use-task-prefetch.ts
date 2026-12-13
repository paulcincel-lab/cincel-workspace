"use client";

import { useEffect } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { taskOpenModeOptions } from "@/lib/query/options/me";
import { taskSheetOptions } from "@/lib/query/options/tareas";

/** Most tasks the idle pass prefetches after `/tareas` loads (#1306, #1315). */
export const TASK_PREFETCH_IDLE_MAX = 4;

/** Wait after a load or a filter change before the idle pass looks at the rows. */
const IDLE_START_MS = 800;

/** Links that open a task's sheet (titles, open icons, Comentarios bubbles). */
const TASK_LINK_SELECTOR = 'a[href*="tarea="]';

/** The task a sheet link opens (`…?tarea=<id>…`), or null. */
export function taskIdFromHref(href: string | null | undefined): string | null {
  if (!href) return null;
  const at = href.indexOf("?");
  if (at < 0) return null;
  return new URLSearchParams(href.slice(at + 1)).get("tarea") || null;
}

/** Distinct task ids of `hrefs`, in order, at most `max`, without the ones `skip` says are loaded. */
export function pickPrefetchIds(
  hrefs: Iterable<string | null | undefined>,
  max: number,
  skip: (id: string) => boolean = () => false,
): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const href of hrefs) {
    if (ids.length >= max) break;
    const id = taskIdFromHref(href);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (!skip(id)) ids.push(id);
  }
  return ids;
}

/** The query keys whose first successful load means task rows are on screen (`tareas.list`, board, cards, page bundle). */
const ROW_QUERY_KINDS = new Set(["list", "board", "by-project", "page"]);

/** True when `queryKey` is a Tareas view that carries task rows. */
export function isTareasRowsKey(queryKey: readonly unknown[]): boolean {
  return queryKey[0] === "tareas" && typeof queryKey[1] === "string" && ROW_QUERY_KINDS.has(queryKey[1]);
}

/** True when `id`'s sheet is in the cache and not stale. */
export function isTaskSheetFresh(client: QueryClient, id: string): boolean {
  const { queryKey, staleTime } = taskSheetOptions(id);
  const state = client.getQueryState(queryKey);
  if (!state || state.status !== "success" || state.isInvalidated) return false;
  return Date.now() - state.dataUpdatedAt < (typeof staleTime === "number" ? staleTime : 0);
}

/**
 * Prefetches task sheets one at a time. Server actions run one after another,
 * so a queue of prefetches would make the click the user is waiting for wait
 * behind them: at most one is in flight, a hovered task jumps the queue, and
 * the idle queue pauses while a sheet is open.
 */
export function createTaskPrefetcher(client: QueryClient, isSheetOpen: () => boolean) {
  let queue: string[] = [];
  let busy = false;
  let disposed = false;

  function pump(): void {
    if (busy || disposed) return;
    while (queue.length > 0 && isTaskSheetFresh(client, queue[0])) queue.shift();
    const id = queue.shift();
    if (!id) return;
    busy = true;
    void client.prefetchQuery(taskSheetOptions(id)).finally(() => {
      busy = false;
      if (!isSheetOpen()) pump();
    });
  }

  return {
    /** The idle pass: replaces what is left of the previous one. */
    queueIdle(ids: string[]): void {
      queue = ids.filter((id) => !isTaskSheetFresh(client, id));
      if (!isSheetOpen()) pump();
    },
    /** A hovered or focused task: next in line, even with a sheet open. */
    hover(id: string): void {
      if (isTaskSheetFresh(client, id)) return;
      queue = [id, ...queue.filter((q) => q !== id)];
      pump();
    },
    /** Resume the idle queue (a sheet closed). */
    resume(): void {
      pump();
    },
    dispose(): void {
      disposed = true;
      queue = [];
    },
  };
}

type IdleHandle = { cancel: () => void };

function whenIdle(run: () => void, delay: number): IdleHandle {
  let idle: number | null = null;
  const timer = window.setTimeout(() => {
    if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(run, { timeout: 2000 });
    else run();
  }, delay);
  return {
    cancel: () => {
      window.clearTimeout(timer);
      if (idle !== null && typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idle);
    },
  };
}

/** The task links on screen, top to bottom, at most `max`; stops at the first one below the fold. */
function visibleTaskHrefs(max: number): (string | null)[] {
  const height = window.innerHeight || document.documentElement.clientHeight;
  const hrefs: (string | null)[] = [];
  for (const a of document.querySelectorAll<HTMLAnchorElement>(TASK_LINK_SELECTOR)) {
    const rect = a.getBoundingClientRect();
    if (rect.top >= height) break;
    if (rect.bottom > 0 && rect.width > 0) hrefs.push(a.getAttribute("href"));
    // Comentarios bubbles share the row: twice the cap still covers `max` distinct tasks.
    if (hrefs.length >= max * 2) break;
  }
  return hrefs;
}

function sheetOpen(): boolean {
  return new URLSearchParams(window.location.search).has("tarea");
}

/**
 * `/tareas` warm-up (#1306): the viewer's "Abrir tareas" mode right away (no
 * panel-then-dialog flash, #1305), then, when the browser is idle, the sheets
 * of the first tasks on screen; a pointer or focus on a task link prefetches
 * that one. Renders nothing; reads the DOM, so it works for every style.
 */
export function TareasTaskPrefetch(): null {
  const client = useQueryClient();

  useEffect(() => {
    void client.prefetchQuery(taskOpenModeOptions());
    const prefetcher = createTaskPrefetcher(client, sheetOpen);

    let idle: IdleHandle | null = null;
    const scheduleIdle = () => {
      idle?.cancel();
      idle = whenIdle(() => {
        if (sheetOpen()) return;
        prefetcher.queueIdle(pickPrefetchIds(visibleTaskHrefs(TASK_PREFETCH_IDLE_MAX), TASK_PREFETCH_IDLE_MAX, (id) => isTaskSheetFresh(client, id)));
      }, IDLE_START_MS);
    };
    scheduleIdle();

    const onIntent = (event: Event) => {
      const link = (event.target as Element | null)?.closest?.(TASK_LINK_SELECTOR);
      const id = taskIdFromHref(link?.getAttribute("href"));
      if (id) prefetcher.hover(id);
    };
    document.addEventListener("pointerover", onIntent, { passive: true });
    document.addEventListener("focusin", onIntent);

    // Rows arrive group by group (and again after a filter change): one idle pass after a list query
    // succeeds. Not on every DOM mutation, which kept pushing the idle timer back.
    const unsubscribe = client.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "success") return;
      if (isTareasRowsKey(event.query.queryKey) && !sheetOpen()) scheduleIdle();
    });

    const onPopState = () => {
      if (!sheetOpen()) prefetcher.resume();
    };
    window.addEventListener("popstate", onPopState);

    return () => {
      idle?.cancel();
      unsubscribe();
      prefetcher.dispose();
      document.removeEventListener("pointerover", onIntent);
      document.removeEventListener("focusin", onIntent);
      window.removeEventListener("popstate", onPopState);
    };
  }, [client]);

  return null;
}
