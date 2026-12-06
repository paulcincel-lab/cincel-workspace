"use client";

import { create } from "zustand";

import { registerUiStoreReset } from "@/lib/query/reset-client-state";

/** Where the note editor was opened from: the Resumen card or the Notas tab. Only that one renders the sheet. */
export type ClienteNotasSurface = "card" | "tab";

/**
 * Notas y seguimiento UI state (#1276): the add/edit sheet, its draft and the
 * note pending a delete confirmation. Notes themselves live in the query cache.
 * Nothing is persisted.
 */
export type ClienteNotasUiState = {
  /** The open editor; `noteId` is null for a new note. */
  editor: { surface: ClienteNotasSurface; noteId: string | null } | null;
  draft: string;
  /** The note whose delete is awaiting confirmation. */
  deleteTarget: { surface: ClienteNotasSurface; noteId: string } | null;
  openNew(surface: ClienteNotasSurface): void;
  openEdit(surface: ClienteNotasSurface, noteId: string, body: string): void;
  setDraft(value: string): void;
  closeEditor(): void;
  askDelete(surface: ClienteNotasSurface, noteId: string): void;
  cancelDelete(): void;
};

const INITIAL = { editor: null, draft: "", deleteTarget: null };

export const useClienteNotasUi = create<ClienteNotasUiState>((set) => ({
  ...INITIAL,
  openNew: (surface) => set({ editor: { surface, noteId: null }, draft: "" }),
  openEdit: (surface, noteId, body) => set({ editor: { surface, noteId }, draft: body }),
  setDraft: (value) => set({ draft: value }),
  closeEditor: () => set({ editor: null, draft: "" }),
  askDelete: (surface, noteId) => set({ deleteTarget: { surface, noteId } }),
  cancelDelete: () => set({ deleteTarget: null }),
}));

/** Back to the initial state (identity change, tests). */
export function resetClienteNotasUi(): void {
  useClienteNotasUi.setState(INITIAL);
}

registerUiStoreReset(resetClienteNotasUi);
