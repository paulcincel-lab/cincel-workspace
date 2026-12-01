"use client";

import type { QueryKey } from "@tanstack/react-query";

import { updateProjectAction, updateProjectInfoAction } from "@/lib/actions/projects-actions";
import type { ProyectoFichaData } from "@/lib/loaders/proyectos";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import type { ProjectDetail, ProjectInput } from "@/lib/types/core";
import type { ProjectInfoPatch } from "@/lib/validation/proyectos-v2";

/**
 * The keys `updateProjectAction` changes (plan §3 Projects): the whole
 * project (`proyectos.detail(id)` prefix: shell, Resumen, every tab), the
 * list, the project picker and Inicio; a client change also the Clientes tab.
 */
export function updateProjectInvalidations(projectId: string, patch: Partial<ProjectInput>): QueryKey[] {
  return [
    qk.proyectos.detail(projectId),
    qk.proyectos.list(),
    qk.shell.projects(),
    qk.catalog.projectOptions(),
    qk.inicio(),
    ...(patch.clientId !== undefined ? [qk.proyectos.tab(projectId, "clientes")] : []),
  ];
}

/**
 * The shared `updateProject` mutation (the ficha's Datos generales and its
 * admin fields, `ProjectAdminFields`). Writes the saved project into
 * `proyectos.tab(id,'ficha')` at once, then invalidates
 * `updateProjectInvalidations`. `onFormError` shows the error copy inline
 * (the patch is a form); without it the error is a toast. `onSaved` runs
 * once the saved project is in the cache, without waiting for the refetch
 * the invalidation starts (the mutation stays pending until it settles).
 */
export function useUpdateProjectMutation(
  projectId: string,
  opts: { onFormError?: (text: string) => void; onSaved?: (project: ProjectDetail) => void } = {},
) {
  return useActionMutation<Partial<ProjectInput>, ProjectDetail>((patch) => updateProjectAction(projectId, patch), {
    errorContext: { entity: "project" },
    onFormError: opts.onFormError,
    setData: (qc, project) => {
      qc.setQueryData<ProyectoFichaData | null>(qk.proyectos.tab(projectId, "ficha"), (old) =>
        old ? { ...old, project } : old,
      );
      opts.onSaved?.(project);
    },
    invalidate: (patch) => updateProjectInvalidations(projectId, patch),
  });
}

/**
 * The validated update of the Ficha fields (`updateProjectInfoAction`, #1215).
 * Writes the patch into `proyectos.tab(id,'ficha')` at once (`setData`), then
 * invalidates the project (shell, Resumen and every tab share the `detail`
 * prefix), the list, the picker and Inicio. `onFormError` shows the error
 * copy inline.
 */
export function useUpdateProjectInfoMutation(
  projectId: string,
  opts: { onFormError?: (text: string) => void; onSaved?: () => void; staff?: Array<{ id: string; name: string }> } = {},
) {
  return useActionMutation<ProjectInfoPatch, { id: string }>(
    (patch) => updateProjectInfoAction({ id: projectId, patch }),
    {
      errorContext: { entity: "project" },
      onFormError: opts.onFormError,
      setData: (qc, _data, patch) => {
        qc.setQueryData<ProyectoFichaData | null>(qk.proyectos.tab(projectId, "ficha"), (old) =>
          old ? { ...old, project: applyInfoPatch(old.project, patch, opts.staff ?? []) } : old,
        );
        opts.onSaved?.();
      },
      invalidate: () => [
        qk.proyectos.detail(projectId),
        qk.proyectos.resumen(projectId),
        qk.proyectos.shell(projectId),
        qk.proyectos.list(),
        qk.shell.projects(),
        qk.catalog.projectOptions(),
        qk.inicio(),
      ],
    },
  );
}

/** The cached project with the saved patch applied (names of a new responsable come from the staff catalog). */
function applyInfoPatch(
  project: ProjectDetail,
  patch: ProjectInfoPatch,
  staff: Array<{ id: string; name: string }>,
): ProjectDetail {
  const { managerId, coordinatorId, ...rest } = patch;
  const next: ProjectDetail = { ...project };
  for (const [key, value] of Object.entries(rest)) {
    if (value !== undefined) (next as Record<string, unknown>)[key] = value;
  }
  if (managerId !== undefined) {
    next.managerId = managerId;
    const found = managerId ? staff.find((s) => s.id === managerId) : null;
    next.manager = found ? { id: found.id, name: found.name } : managerId ? project.manager : null;
  }
  if (coordinatorId !== undefined) {
    next.coordinatorId = coordinatorId;
    const found = coordinatorId ? staff.find((s) => s.id === coordinatorId) : null;
    next.coordinator = found ? { id: found.id, name: found.name } : coordinatorId ? project.coordinator : null;
  }
  return next;
}
