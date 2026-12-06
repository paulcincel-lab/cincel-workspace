"use client";

import { create } from "zustand";

import { registerUiStoreReset } from "@/lib/query/reset-client-state";
import type { PersonasLayout } from "@/lib/types/talentos-v2";

/**
 * Talentos v2 UI state (#1278): the cards / list toggle of the overview, the
 * only view switch (D10), and the Editar sheet of the profile (#1282). Filters live in the URL, data in the query cache.
 * Nothing is persisted.
 */
export type PersonasUiState = {
  layout: PersonasLayout;
  setLayout(layout: PersonasLayout): void;
  /** The "Editar" sheet of the worker profile (#1282). */
  perfilEditOpen: boolean;
  setPerfilEditOpen(open: boolean): void;
};

const INITIAL = { layout: "tarjetas" as PersonasLayout, perfilEditOpen: false };

export const usePersonasUi = create<PersonasUiState>((set) => ({
  ...INITIAL,
  setLayout: (layout) => set({ layout }),
  setPerfilEditOpen: (perfilEditOpen) => set({ perfilEditOpen }),
}));

/** Back to the initial state (identity change, tests). */
export function resetPersonasUi(): void {
  usePersonasUi.setState(INITIAL);
}

registerUiStoreReset(resetPersonasUi);
