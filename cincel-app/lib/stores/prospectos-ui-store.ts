"use client";

import { create } from "zustand";

import { registerUiStoreReset } from "@/lib/query/reset-client-state";
import type { ProspectStage } from "@/lib/types/proyectos-v2";

/**
 * UI state of the Prospectos section (#1211): the stage tile that filters the
 * rows, the search text, the prospect open in the edit sheet or in the
 * promote dialog, and the rows just added (they animate in). Nothing is
 * persisted; the rows themselves are `qk.proyectos.prospectos(f)`.
 */
export const PROSPECTOS_NEW_MAX = 20;

export type ProspectosUiState = {
  stage: ProspectStage | null;
  q: string;
  editingId: string | null;
  promotingId: string | null;
  recent: string[];
  setStage(stage: ProspectStage | null): void;
  setQ(q: string): void;
  edit(id: string | null): void;
  promote(id: string | null): void;
  markNew(...ids: string[]): void;
};

export const PROSPECTOS_UI_INITIAL: Pick<ProspectosUiState, "stage" | "q" | "editingId" | "promotingId" | "recent"> = {
  stage: null,
  q: "",
  editingId: null,
  promotingId: null,
  recent: [],
};

export const useProspectosUi = create<ProspectosUiState>((set) => ({
  ...PROSPECTOS_UI_INITIAL,
  setStage: (stage) => set({ stage }),
  setQ: (q) => set({ q }),
  edit: (editingId) => set({ editingId }),
  promote: (promotingId) => set({ promotingId }),
  markNew: (...ids) => set((s) => ({ recent: [...ids, ...s.recent.filter((x) => !ids.includes(x))].slice(0, PROSPECTOS_NEW_MAX) })),
}));

/** Back to the initial state (identity change, tests). */
export function resetProspectosUi(): void {
  useProspectosUi.setState(PROSPECTOS_UI_INITIAL);
}

registerUiStoreReset(resetProspectosUi);
