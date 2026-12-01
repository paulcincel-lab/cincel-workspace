"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { registerPersistedStore } from "@/components/shell/UiStoresHydrator";
import { registerUiStoreReset } from "@/lib/query/reset-client-state";
import { EMPTY_NEW_PROJECT_DRAFT, type NewProjectDraft } from "@/lib/types/proyectos-v2";

/** sessionStorage key of the Nuevo proyecto draft: a reload keeps it, a new tab starts empty. */
export const NUEVO_PROYECTO_STORAGE_KEY = "cincel.ui.nuevo-proyecto.v1";

/** The wizard's steps, in order. */
export const NUEVO_PROYECTO_STEPS = ["info", "alcance", "equipo", "confirmar"] as const;
export type NuevoProyectoStep = (typeof NUEVO_PROYECTO_STEPS)[number];

/**
 * Page-scoped state of `/proyectos/nuevo`: the current step and the draft of
 * the four steps. The cover
 * `File` cannot be serialized, so it lives in memory only. `skipHydration`:
 * `<UiStoresHydrator/>` rehydrates after the first client render.
 */
export type NuevoProyectoState = {
  step: NuevoProyectoStep;
  draft: NewProjectDraft;
  /** The Etapa inicial was picked or defaulted; before that the form applies the flow's default. */
  startTouched: boolean;
  coverFile: File | null;
  setStep(step: NuevoProyectoStep): void;
  patchDraft(patch: Partial<NewProjectDraft>): void;
  setStartTouched(touched: boolean): void;
  setCoverFile(file: File | null): void;
  /** Clears the draft (Cancelar, after a successful create, identity change). */
  reset(): void;
};

const INITIAL = {
  step: "info" as NuevoProyectoStep,
  draft: EMPTY_NEW_PROJECT_DRAFT,
  startTouched: false,
  coverFile: null as File | null,
};

function isStep(value: unknown): value is NuevoProyectoStep {
  return typeof value === "string" && (NUEVO_PROYECTO_STEPS as readonly string[]).includes(value);
}

export const useNuevoProyectoStore = create<NuevoProyectoState>()(
  persist(
    (set) => ({
      ...INITIAL,
      setStep: (step) => set({ step }),
      patchDraft: (patch) => set((s) => ({ draft: { ...s.draft, ...patch } })),
      setStartTouched: (startTouched) => set({ startTouched }),
      setCoverFile: (coverFile) => set({ coverFile }),
      reset: () => set({ ...INITIAL }),
    }),
    {
      name: NUEVO_PROYECTO_STORAGE_KEY,
      version: 1,
      // Storage failures (private mode, blocked site data) leave the draft in memory only.
      storage: createJSONStorage(() => {
        try {
          return window.sessionStorage;
        } catch {
          return { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
        }
      }),
      partialize: (s) => ({
        step: s.step,
        draft: s.draft,
        startTouched: s.startTouched,
      }),
      // A stored value of another shape never breaks the store.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<NuevoProyectoState>;
        return {
          ...current,
          step: isStep(p.step) ? p.step : current.step,
          draft: p.draft && typeof p.draft === "object" ? { ...EMPTY_NEW_PROJECT_DRAFT, ...p.draft } : current.draft,
          startTouched: p.startTouched === true,
        };
      },
      skipHydration: true,
    },
  ),
);

registerPersistedStore(useNuevoProyectoStore);

/** Back to an empty draft on step 1 (identity change, tests). */
export function resetNuevoProyecto(): void {
  useNuevoProyectoStore.setState({ ...INITIAL });
}

registerUiStoreReset(resetNuevoProyecto);
