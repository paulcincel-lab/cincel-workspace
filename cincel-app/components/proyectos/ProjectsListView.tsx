"use client";

import { ProyectosTerminados } from "@/components/proyectos/ProyectosTerminados";
import { ProjectsVisualLayout } from "@/components/widgets/ProjectsVisualLayout";

export type ProjectsListViewProps = {
  /** The list section shown below the section tabs, KPIs and trend. */
  section: "en_proceso" | "terminados";
  /** "+ Nuevo proyecto" (the Nuevo proyecto page). */
  onNewProject: () => void;
};

/**
 * The one projects list (Proyectos has a single experience): FilterBar and
 * ProjectTable of En proceso or Terminados. Entry point of the list area;
 * for now it renders the current default view.
 */
export function ProjectsListView({ section, onNewProject }: ProjectsListViewProps) {
  if (section === "terminados") return <ProyectosTerminados />;
  return <ProjectsVisualLayout onNewProject={onNewProject} />;
}
