"use client";

import { create } from "zustand";

import { registerUiStoreReset } from "@/lib/query/reset-client-state";
import type { PotencialDraft } from "@/lib/types/clientes-v2";

/**
 * Clientes v2 UI state (#1267): the "Registro rápido" sheet (open, its draft
 * and "Guardar y crear otro") and the "Nuevo / Editar cliente" form. Filters
 * live in the URL, data in the query cache. Nothing is persisted.
 */
export type ClientesUiState = {
  quickAddOpen: boolean;
  quickAddDraft: PotencialDraft;
  createAnother: boolean;
  /** The client being edited, "nuevo" for a new one, null when the form is closed. */
  clienteForm: string | "nuevo" | null;
  openQuickAdd(): void;
  closeQuickAdd(): void;
  patchQuickAddDraft(patch: Partial<PotencialDraft>): void;
  clearQuickAddDraft(): void;
  setCreateAnother(value: boolean): void;
  openClienteForm(target: string | "nuevo"): void;
  closeClienteForm(): void;
};

export const EMPTY_POTENCIAL_DRAFT: PotencialDraft = {
  name: "",
  projectKind: "residencial",
  contactName: null,
  phone: null,
  email: null,
  estado: "en_revision",
};

const INITIAL = {
  quickAddOpen: false,
  quickAddDraft: EMPTY_POTENCIAL_DRAFT,
  createAnother: false,
  clienteForm: null,
};

export const useClientesUi = create<ClientesUiState>((set) => ({
  ...INITIAL,
  openQuickAdd: () => set({ quickAddOpen: true }),
  closeQuickAdd: () => set({ quickAddOpen: false }),
  patchQuickAddDraft: (patch) => set((s) => ({ quickAddDraft: { ...s.quickAddDraft, ...patch } })),
  clearQuickAddDraft: () => set({ quickAddDraft: EMPTY_POTENCIAL_DRAFT }),
  setCreateAnother: (value) => set({ createAnother: value }),
  openClienteForm: (target) => set({ clienteForm: target }),
  closeClienteForm: () => set({ clienteForm: null }),
}));

/** Back to the initial state (identity change, tests). */
export function resetClientesUi(): void {
  useClientesUi.setState(INITIAL);
}

registerUiStoreReset(resetClientesUi);
