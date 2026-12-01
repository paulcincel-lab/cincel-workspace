"use client";

import { create, type StoreApi, type UseBoundStore } from "zustand";

import { registerUiStoreReset } from "@/lib/query/reset-client-state";

/**
 * Column visibility of the /proyectos Analítico table (UI state, zustand.md
 * §2.4). With the sections on, the table opens on the slide's columns
 * (Proyecto, Etapa, Responsable, Avance, Tareas, Equipo de apoyo); today's
 * analytic columns stay behind the "Columnas" menu. `shown` lists the extra
 * columns the viewer turned on. Session only, cleared on an identity change.
 */
export const EXTRA_ANALITICO_COLUMNS = [
  "deviation",
  "open",
  "overdue",
  "overduePct",
  "avgDelayDays",
  "nextDelivery",
  "budgetSpentPct",
] as const;

export type ProyectosColumnsState = {
  shown: string[];
  toggle(key: string): void;
  reset(): void;
};

export const PROYECTOS_COLUMNS_INITIAL: Pick<ProyectosColumnsState, "shown"> = { shown: [] };

export const useProyectosColumns: UseBoundStore<StoreApi<ProyectosColumnsState>> = create<ProyectosColumnsState>((set) => ({
  ...PROYECTOS_COLUMNS_INITIAL,
  toggle: (key) =>
    set((state) => ({ shown: state.shown.includes(key) ? state.shown.filter((k) => k !== key) : [...state.shown, key] })),
  reset: () => set(PROYECTOS_COLUMNS_INITIAL),
}));

export function resetProyectosColumns(): void {
  useProyectosColumns.setState(PROYECTOS_COLUMNS_INITIAL);
}

export const selectShownColumns = (s: ProyectosColumnsState) => s.shown;

registerUiStoreReset(resetProyectosColumns);
