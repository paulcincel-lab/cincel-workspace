"use client";

import { create } from "zustand";

import { registerUiStoreReset } from "@/lib/query/reset-client-state";
import type { PersonasLayout } from "@/lib/types/talentos-v2";

/**
 * Talentos v2 UI state (#1278): the cards / list toggle of the overview, the
 * only view switch (D10). Filters live in the URL, data in the query cache.
 * Nothing is persisted.
 */
export type PersonasUiState = {
  layout: PersonasLayout;
  setLayout(layout: PersonasLayout): void;
};

const INITIAL = { layout: "tarjetas" as PersonasLayout };

export const usePersonasUi = create<PersonasUiState>((set) => ({
  ...INITIAL,
  setLayout: (layout) => set({ layout }),
}));

/** Back to the initial state (identity change, tests). */
export function resetPersonasUi(): void {
  usePersonasUi.setState(INITIAL);
}

registerUiStoreReset(resetPersonasUi);
