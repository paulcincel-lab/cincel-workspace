"use client";

import { useMemo } from "react";
import { useInfiniteQuery, useSuspenseQuery } from "@tanstack/react-query";

import { ResumenVisualLayout } from "@/components/widgets/ResumenVisualLayout";
import { useQuickAddCreate } from "@/components/tareas/quick-add-create";
import { resolveActivitiesCapabilities, resolveProjectsCapabilities } from "@/lib/auth/permissions";
import { setTaskStatusAction } from "@/lib/actions/tasks-actions";
import { useActionMutation } from "@/lib/query/mutation";
import { qk } from "@/lib/query/keys";
import type { ProjectSummaryInput } from "@/lib/proyectos/project-summary";
import { proyectoHistoryOptions, proyectoResumenSummaryOptions } from "@/lib/query/options/proyectos";
import { EMPTY_RESUMEN_SUMMARY } from "@/lib/proyectos/resumen-summary";
import { useNewTaskUi } from "@/lib/stores/new-task-store";
import { useQuickAddRecent } from "@/lib/stores/quick-add-store";
import { selectAuthenticatedUser, useSessionStore } from "@/lib/stores/session-store";

export type ProjectResumenViewProps = { data: ProjectSummaryInput };

/**
 * The one Resumen of a project (Proyectos has a single experience): the
 * 3-column grid of the Cincel design system. Entry point of the Resumen
 * area; for now it renders the current default view.
 */
export function ProjectResumenView({ data }: ProjectResumenViewProps) {
  const projectId = data.project.id;
  const { data: summary } = useSuspenseQuery(proyectoResumenSummaryOptions(projectId));
  const history = useInfiniteQuery(proyectoHistoryOptions(projectId));
  const user = useSessionStore(selectAuthenticatedUser);
  // No signed-in user (not yet seeded) means no create permission.
  const canCreate = useMemo(() => (user ? resolveActivitiesCapabilities(user).canCreateActivity : false), [user]);
  const canChangeStatus = useMemo(() => (user ? resolveActivitiesCapabilities(user).statusScope !== "none" : false), [user]);
  const canUploadPhotos = useMemo(() => (user ? resolveProjectsCapabilities(user).canEditProjectGeneral : false), [user]);
  // "Lo que sigue" check boxes (#1213): complete a task or put it back; the project's queries refresh.
  const setStatus = useActionMutation<{ id: string; done: boolean }, unknown>(
    ({ id, done }) => setTaskStatusAction(id, done ? "completado" : "pendiente"),
    { invalidate: () => [qk.proyectos.detail(projectId), qk.proyectos.list()] },
  );
  const { create } = useQuickAddCreate();
  const recentIds = useQuickAddRecent((state) => state.recent);
  const openNewTask = useNewTaskUi((state) => state.openNewTask);

  return (
    <ResumenVisualLayout
      data={data}
      summary={summary ?? EMPTY_RESUMEN_SUMMARY}
      history={{
        events: history.data?.pages[0]?.events ?? [],
        status: history.isPending ? "pending" : history.isError && !history.data ? "error" : "success",
        onRetry: () => void history.refetch(),
      }}
      canCreate={canCreate}
      onQuickAdd={create}
      onNewTask={() => openNewTask({ projectId }, "proyecto")}
      recentIds={recentIds}
      canUploadPhotos={canUploadPhotos}
      onToggleTask={canChangeStatus ? (id, done) => setStatus.mutate({ id, done }) : undefined}
    />
  );
}
