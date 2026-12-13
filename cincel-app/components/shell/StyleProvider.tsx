"use client";

import { useSearchParams } from "next/navigation";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useStore, type StoreApi } from "zustand";
import { useShallow } from "zustand/react/shallow";

import {
  AppearanceStoreProvider,
  createAppearanceStore,
  useAppearanceStoreApiOrNull,
  type AppearanceState,
  type StyleScope,
} from "@/lib/stores/appearance-store";
import type { PresentationStyle, ResolvedAppearance } from "@/lib/types/redesign";
import { resolveAppearance } from "@/lib/ui/preferences";
import { ESTILO_PARAM, parsePresentationStyle } from "@/lib/ui/style-override";
import { DEFAULT_ORG_APPEARANCE } from "@/lib/ui/themes";

/**
 * The presentation style of the page (redesign FE §4.2, §15.1), read from the
 * `useAppearance` store (zustand.md §2.6, decision D2). There is no style
 * context: `style` and `fixedByOrg` come from the store the root layout
 * seeds, and a staff page's `?estilo=` override is read from the URL
 * (`EstiloOverrideProvider`, never mirrored into the store; ignored when the
 * organization fixed the style). So a style saved on one page is what the
 * next page shows, without a reload. `setStyle` switches the style
 * client-side; persisting it (`setPreference` for staff, the
 * `cincel-portal-style` cookie for the portal) belongs to `EstiloSwitch`.
 *
 * Reads and sets the style but renders no per-style markup (guard allowlist,
 * FE §17).
 */
export type StyleContextValue = {
  style: PresentationStyle;
  setStyle(style: PresentationStyle): void;
  isOverridden: boolean;
  /** Where the style is persisted: user preferences (staff) or the portal cookie. */
  scope: StyleScope;
  /** True when the organization fixed the style; `EstiloSwitch` is then disabled. */
  isFixed: boolean;
};

/** What a tree without any appearance store renders: Visual, nothing fixed, a no-op `setStyle`. */
const DEFAULT_APPEARANCE: ResolvedAppearance = {
  ...resolveAppearance({ ...DEFAULT_ORG_APPEARANCE, v: 1 }, null),
  style: "visual",
};

let fallbackStore: StoreApi<AppearanceState> | null = null;

/** Read-only store for trees rendered outside `AppearanceStoreProvider`; its setters do nothing. */
function getFallbackStore(): StoreApi<AppearanceState> {
  if (!fallbackStore) {
    fallbackStore = createAppearanceStore(DEFAULT_APPEARANCE);
    fallbackStore.setState({ setStyle: () => {}, setPreference: async () => {}, applyServer: () => {} });
  }
  return fallbackStore;
}

const selectStyle = (s: AppearanceState): StyleContextValue => ({
  style: s.appearance.style,
  setStyle: s.setStyle,
  isOverridden: s.isStyleOverridden,
  scope: s.styleScope,
  isFixed: s.fixedByOrg,
});

const NoEstilosContext = createContext(false);

/** The parsed `?estilo=` override (a style name), or null: none, or an unknown value. */
const EstiloOverrideContext = createContext<PresentationStyle | null>(null);

/**
 * The one reader of `?estilo=` (`useSearchParams`) for `useStyle`, mounted in
 * the shell. It re-renders on every URL change, but its children are the
 * caller's elements and its value is a string, so `useStyle` consumers
 * re-render only when `?estilo=` itself changes (#1313).
 */
export function EstiloOverrideProvider({ children }: { children: ReactNode }) {
  const override = parsePresentationStyle(useSearchParams()?.get(ESTILO_PARAM) ?? null);
  return <EstiloOverrideContext.Provider value={override}>{children}</EstiloOverrideContext.Provider>;
}

/**
 * Marks a subtree as a page without Estilos (`/proyectos` has one experience).
 * Inside it `useStyle` behaves as when the organization fixed the style:
 * `isFixed` is true (so `EstiloSwitch` renders nothing for staff) and the
 * `?estilo=` override is ignored. The stored user or organization style is
 * not touched, so every other page keeps it. Mounted by
 * `app/(staff)/proyectos/layout.tsx`.
 */
export function NoEstilosProvider({ children }: { children: ReactNode }) {
  return <NoEstilosContext.Provider value={true}>{children}</NoEstilosContext.Provider>;
}

/**
 * The current style: a staff page's `?estilo=` override when the organization
 * allows one, else the nearest appearance store's; Visual outside any store.
 */
export function useStyle(): StyleContextValue {
  const store = useAppearanceStoreApiOrNull() ?? getFallbackStore();
  const base = useStore(store, useShallow(selectStyle));
  const override = useContext(EstiloOverrideContext);
  const noEstilos = useContext(NoEstilosContext);
  return useMemo(() => {
    // A page without Estilos is treated like an organization-fixed style: no switch, no `?estilo=`.
    if (noEstilos) return { ...base, isOverridden: false, isFixed: true };
    // A store seeded for an override (or the portal's cookie style) already decided.
    if (!override || base.isOverridden || base.isFixed || base.scope !== "staff") return base;
    return { ...base, style: override, isOverridden: true };
  }, [base, override, noEstilos]);
}

export type StyleProviderProps = {
  style: PresentationStyle;
  scope: StyleScope;
  /** True when `style` came from the `?estilo=` URL override. */
  isOverridden?: boolean;
  /** True when the organization does not allow a personal style (`allowUserOverride` false). */
  fixedByOrg?: boolean;
  children: ReactNode;
};

/**
 * Seeds a style for a subtree that does not follow the staff preference: the
 * portal (its style is the cookie), a widget preview fixed to one style
 * (`TeamHoursTable`) and tests. Staff pages never wrap themselves: their
 * style is the root store plus the `?estilo=` URL override (`useStyle`). It
 * holds no context of its own:
 *
 * - Inside the root store, a staff wrapper without `isOverridden` renders its
 *   children as they are (they read the root store). When the organization
 *   fixed the style, an override is ignored the same way.
 * - With an override, on the portal or outside any store, it seeds a store
 *   for its subtree from the surrounding appearance with `style` in place.
 */
export function StyleProvider(props: StyleProviderProps) {
  const parent = useAppearanceStoreApiOrNull();
  const store = parent ?? getFallbackStore();
  const parentAppearance = useStore(store, (s) => s.appearance);
  const parentFixed = useStore(store, (s) => s.fixedByOrg);

  const fixedByOrg = props.fixedByOrg ?? parentFixed;
  const overridden = (props.isOverridden ?? false) && !(parent !== null && fixedByOrg);
  const passThrough = parent !== null && props.scope === "staff" && !overridden;

  const initial = useMemo<ResolvedAppearance>(
    () => ({ ...parentAppearance, style: props.style }),
    [parentAppearance, props.style],
  );

  if (passThrough) return <>{props.children}</>;
  return (
    <AppearanceStoreProvider
      initial={initial}
      fixedByOrg={fixedByOrg}
      isStyleOverridden={overridden}
      styleScope={props.scope}
    >
      {props.children}
    </AppearanceStoreProvider>
  );
}
