"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { ProjectResumenView } from "@/components/proyectos/ProjectResumenView";
import { ErrorState } from "@/components/shell/ErrorState";
import type { ProjectSummaryInput } from "@/lib/proyectos/project-summary";
import { proyectoResumenOptions } from "@/lib/query/options/proyectos";

/** The Resumen tab of one project, read from `qk.proyectos.resumen(id)`. */
export type ProjectSummaryProps = { projectId: string };

/**
 * Everything the Resumen renders, loaded on the server (see
 * `lib/proyectos/project-resumen.ts`). `showClientContacts` is
 * `canSeeAdminData`, or a project member with `clients.canViewClients`;
 * `showBudget` is `canSeeAdminData`.
 */
export type ProjectSummaryContentProps = { data: ProjectSummaryInput };

export const RESUMEN_NOT_FOUND_TITLE = "Proyecto no encontrado";

/**
 * Proyecto · Resumen: reads `qk.proyectos.resumen(id)` (prefetched by the
 * page, so the first render makes no call) and renders `ProjectSummaryContent`.
 * Null data (the project is gone or out of reach) shows the not-found state.
 */
export function ProjectSummary({ projectId }: ProjectSummaryProps) {
  const { data } = useSuspenseQuery(proyectoResumenOptions(projectId));
  if (!data) {
    return <ErrorState title={RESUMEN_NOT_FOUND_TITLE} description="El proyecto no existe o ya no tienes acceso." />;
  }
  return <ProjectSummaryContent data={data} />;
}

/**
 * Proyecto · Resumen: renders the single `ProjectResumenView`. Every view
 * gets the same Resumen data; the budget is absent without `showBudget` and
 * the client contacts without `showClientContacts`.
 */
export function ProjectSummaryContent({ data }: ProjectSummaryContentProps) {
  return <ProjectResumenView data={data} />;
}
