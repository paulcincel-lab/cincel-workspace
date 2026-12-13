"use client";

import { createContext, memo, useContext, useMemo, type ComponentType, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Params that open something over Mi espacio (the task sheet, a note, a Gmail
 * thread), never part of what the views show. Opening or closing one changes
 * only these, so the location the views read stays the same object (#1313).
 */
export const OVERLAY_PARAMS = ["tarea", "nota", "correo"] as const;

/** `search` without the overlay params, in its original order (no leading `?`). */
export function listSearchOf(search: string): string {
  const params = new URLSearchParams(search);
  for (const name of OVERLAY_PARAMS) params.delete(name);
  return params.toString();
}

export type MiEspacioLocation = {
  pathname: string;
  /** The URL's search without the overlay params (no leading `?`). */
  search: string;
  /** `search` parsed. Treat as read-only. */
  params: URLSearchParams;
};

const MiEspacioLocationContext = createContext<MiEspacioLocation | null>(null);

/**
 * The one `useSearchParams` reader above the Mi espacio views. It re-renders
 * on every URL change but its value only changes with the list part, and its
 * children are the caller's elements, so `?tarea=`, `?nota=` and `?correo=`
 * re-render nothing under it but the hosts that read those params themselves.
 */
export function MiEspacioLocationProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/mi-espacio";
  const search = listSearchOf(useSearchParams()?.toString() ?? "");
  const value = useMemo<MiEspacioLocation>(
    () => ({ pathname, search, params: new URLSearchParams(search) }),
    [pathname, search],
  );
  return <MiEspacioLocationContext.Provider value={value}>{children}</MiEspacioLocationContext.Provider>;
}

/** The nearest provider's value. */
export function useMiEspacioLocation(): MiEspacioLocation {
  const location = useContext(MiEspacioLocationContext);
  if (!location) throw new Error("useMiEspacioLocation needs a <MiEspacioLocationProvider>");
  return location;
}

/**
 * `Inner`, memoized, under the nearest provider, or under its own when
 * mounted alone (tests, another page).
 */
export function withMiEspacioLocation<P extends object>(Inner: ComponentType<P>, name: string): ComponentType<P> {
  const Memo = memo(Inner);
  function WithMiEspacioLocation(props: P) {
    const location = useContext(MiEspacioLocationContext);
    return location ? (
      <Memo {...props} />
    ) : (
      <MiEspacioLocationProvider>
        <Memo {...props} />
      </MiEspacioLocationProvider>
    );
  }
  WithMiEspacioLocation.displayName = name;
  return WithMiEspacioLocation;
}
