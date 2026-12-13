"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";

import { parseTareasQuery, type TareasQuery } from "@/lib/tareas/query";
import { useHideCompletedPreference } from "@/lib/stores/appearance-store";

/**
 * Params that open something over the list (the task sheet and its comment
 * box), never part of what the list shows. Opening or closing a task changes
 * only these, so the list's location stays the same object (#1306).
 */
export const OVERLAY_PARAMS = ["tarea", "comentar"] as const;

/** `search` without the overlay params, in its original order (no leading `?`). */
export function listSearchOf(search: string): string {
  const params = new URLSearchParams(search);
  for (const name of OVERLAY_PARAMS) params.delete(name);
  return params.toString();
}

export type TareasLocation = {
  pathname: string;
  /** The URL's search without the overlay params (no leading `?`). */
  listSearch: string;
  /** The `/tareas` query parsed from `listSearch`. */
  query: TareasQuery;
};

const TareasLocationContext = createContext<TareasLocation | null>(null);

/**
 * The one `useSearchParams` reader above the Tareas views. It re-renders on
 * every URL change, but its value only changes when the list part does, and
 * its children are the caller's elements, so opening a task (`?tarea=`)
 * re-renders nothing under it but the sheet host, which reads the URL itself.
 */
export function TareasLocationProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/tareas";
  const listSearch = listSearchOf(useSearchParams()?.toString() ?? "");
  // A URL without `?completadas=` follows the viewer's "Ocultar completadas" preference.
  const [hideCompleted] = useHideCompletedPreference();
  const value = useMemo<TareasLocation>(
    () => ({
      pathname,
      listSearch,
      query: parseTareasQuery(new URLSearchParams(listSearch), { completadas: !hideCompleted }),
    }),
    [pathname, listSearch, hideCompleted],
  );
  return <TareasLocationContext.Provider value={value}>{children}</TareasLocationContext.Provider>;
}

/** The nearest `TareasLocationProvider`'s value, or null outside one. */
export function useTareasLocationOrNull(): TareasLocation | null {
  return useContext(TareasLocationContext);
}

/** The nearest `TareasLocationProvider`'s value. */
export function useTareasLocation(): TareasLocation {
  const location = useContext(TareasLocationContext);
  if (!location) throw new Error("useTareasLocation needs a <TareasLocationProvider>");
  return location;
}
