"use client";

import { create } from "zustand";

import { registerUiStoreReset } from "@/lib/query/reset-client-state";
import type { TerminadosFilters } from "@/lib/types/proyectos-v2";

/**
 * UI state of the Terminados section (`/proyectos?seccion=terminados`): the
 * filters and the cursors of the pages "Cargar más" has opened after the
 * first. The filters are the query key's input (`qk.proyectos.terminados`);
 * `cursors` are the `nextCursor` values asked so far, in order, and are
 * dropped whenever a filter changes. Nothing is persisted.
 */
export type TerminadosFiltersState = Omit<TerminadosFilters, "cursor">;

export type TerminadosUiState = TerminadosFiltersState & {
  cursors: string[];
  setQuery(q: string): void;
  setResponsable(responsable: string | null): void;
  setIncluirCancelados(value: boolean): void;
  /** Opens the next page, once per cursor. */
  loadMore(cursor: string): void;
};

export const TERMINADOS_INITIAL: TerminadosFiltersState & { cursors: string[] } = {
  q: "",
  responsable: null,
  incluirCancelados: false,
  cursors: [],
};

export const useTerminadosUi = create<TerminadosUiState>((set) => ({
  ...TERMINADOS_INITIAL,
  setQuery: (q) => set({ q, cursors: [] }),
  setResponsable: (responsable) => set({ responsable, cursors: [] }),
  setIncluirCancelados: (incluirCancelados) => set({ incluirCancelados, cursors: [] }),
  loadMore: (cursor) => set((s) => (s.cursors.includes(cursor) ? s : { cursors: [...s.cursors, cursor] })),
}));

export const selectTerminadosQuery = (s: TerminadosUiState): string => s.q;
export const selectTerminadosResponsable = (s: TerminadosUiState): string | null => s.responsable;
export const selectTerminadosIncluirCancelados = (s: TerminadosUiState): boolean => s.incluirCancelados;
export const selectTerminadosCursors = (s: TerminadosUiState): string[] => s.cursors;

/** Back to the initial state (identity change, tests). */
export function resetTerminadosUi(): void {
  useTerminadosUi.setState(TERMINADOS_INITIAL);
}

registerUiStoreReset(resetTerminadosUi);
