"use client";

import { useCallback, useMemo } from "react";
import { toast } from "sonner";

import type { TableRowAction } from "@/components/widgets/table-rows";
import { setProjectStatusAction } from "@/lib/actions/projects-actions";
import type { ProyectosPageData } from "@/lib/loaders/proyectos";
import { PROYECTOS_SECCIONES_ENABLED } from "@/lib/proyectos-v2/flags";
import { useActionMutation } from "@/lib/query/mutation";
import { qk } from "@/lib/query/keys";
import type { ProjectListItem } from "@/lib/types/core";
import type { ProjectStatusChange, SectionCounts } from "@/lib/types/proyectos-v2";

/** Copy of the row menu entries and their toasts (Spanish, sentence case). */
export const PROJECT_PAUSE_LABEL = "Pausar";
export const PROJECT_RESUME_LABEL = "Reanudar";
export const PROJECT_FINISH_LABEL = "Marcar como terminado";
export const PROJECT_STATUS_TOAST: Record<ProjectStatusChange, string> = {
  pausar: "Proyecto pausado",
  reanudar: "Proyecto reanudado",
  terminar: "Proyecto marcado como terminado",
  reabrir: "Proyecto reabierto",
};

export type ProjectStatusVars = { id: string; change: ProjectStatusChange };
type Snapshot = { list: ProyectosPageData | undefined; counts: SectionCounts | undefined };

/** The list as it reads once `change` applies: `terminar` leaves En proceso, the others flip `activo` and `pausado`. */
export function applyStatusToList(data: ProyectosPageData, { id, change }: ProjectStatusVars): ProyectosPageData {
  if (change === "terminar") {
    return {
      ...data,
      projects: data.projects.filter((p) => p.id !== id),
      portfolio: data.portfolio.filter((p) => p.projectId !== id),
    };
  }
  const status = change === "pausar" ? "pausado" : change === "reanudar" ? "activo" : null;
  if (!status) return data;
  return { ...data, projects: data.projects.map((p) => (p.id === id ? { ...p, status } : p)) };
}

/** The tab counts as they read once `change` applies (only terminar and reabrir move a project between sections). */
export function applyStatusToCounts(counts: SectionCounts, change: ProjectStatusChange): SectionCounts {
  if (change === "terminar") {
    return { ...counts, en_proceso: Math.max(0, counts.en_proceso - 1), terminados: counts.terminados + 1 };
  }
  if (change === "reabrir") {
    return { ...counts, en_proceso: counts.en_proceso + 1, terminados: Math.max(0, counts.terminados - 1) };
  }
  return counts;
}

/** The `⋯` entries of a project in En proceso: Pausar or Reanudar, and Marcar como terminado. */
export function statusActionsFor(
  status: ProjectListItem["status"],
  run: (change: ProjectStatusChange) => void,
): TableRowAction[] {
  if (status !== "activo" && status !== "pausado") return [];
  return [
    status === "activo"
      ? { id: "pausar-proyecto", label: PROJECT_PAUSE_LABEL, onSelect: () => run("pausar") }
      : { id: "reanudar-proyecto", label: PROJECT_RESUME_LABEL, onSelect: () => run("reanudar") },
    { id: "terminar-proyecto", label: PROJECT_FINISH_LABEL, onSelect: () => run("terminar") },
  ];
}

export type ProjectStatusActions = {
  /** The row's menu entries; none without edit rights, with the sections off, or for a project that is not en proceso. */
  rowActions(id: string): TableRowAction[];
};

/**
 * Pausar, reanudar and terminar from the row menus (P5): `setProjectStatusAction`
 * through `useActionMutation`, patching the cached list and the section counts
 * at once and rolling both back when the server refuses. The server checks the
 * role again.
 */
export function useProjectStatusActions(projects: ProjectListItem[], canEdit: boolean): ProjectStatusActions {
  const mutation = useActionMutation<ProjectStatusVars, { id: string }, Snapshot>(
    (vars) => setProjectStatusAction(vars),
    {
      optimistic: {
        onMutate: async (qc, vars) => {
          await Promise.all([
            qc.cancelQueries({ queryKey: qk.proyectos.list() }),
            qc.cancelQueries({ queryKey: qk.proyectos.counts() }),
          ]);
          const snapshot: Snapshot = {
            list: qc.getQueryData<ProyectosPageData>(qk.proyectos.list()),
            counts: qc.getQueryData<SectionCounts>(qk.proyectos.counts()),
          };
          if (snapshot.list) qc.setQueryData(qk.proyectos.list(), applyStatusToList(snapshot.list, vars));
          if (snapshot.counts) qc.setQueryData(qk.proyectos.counts(), applyStatusToCounts(snapshot.counts, vars.change));
          return snapshot;
        },
        rollback: (qc, snapshot) => {
          if (snapshot.list) qc.setQueryData(qk.proyectos.list(), snapshot.list);
          if (snapshot.counts) qc.setQueryData(qk.proyectos.counts(), snapshot.counts);
        },
      },
      errorContext: { entity: "project" },
      invalidate: [
        qk.proyectos.all,
        qk.shell.projects(),
        qk.catalog.projectOptions(),
        qk.inicio(),
        qk.tareas.all,
      ],
    },
  );
  const { mutate } = mutation;
  const statusById = useMemo(() => new Map(projects.map((p) => [p.id, p.status])), [projects]);
  const rowActions = useCallback(
    (id: string): TableRowAction[] => {
      if (!PROYECTOS_SECCIONES_ENABLED || !canEdit) return [];
      const status = statusById.get(id);
      if (!status) return [];
      return statusActionsFor(status, (change) => mutate({ id, change }, { onSuccess: () => toast.success(PROJECT_STATUS_TOAST[change]) }));
    },
    [canEdit, statusById, mutate],
  );
  return { rowActions };
}
