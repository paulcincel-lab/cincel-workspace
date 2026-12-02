"use client";

import { ProspectosVisualLayout } from "@/components/widgets/ProspectosVisualLayout";
import type { ProspectosLayoutProps } from "@/components/widgets/prospectos-parts";

export type ProspectosViewProps = ProspectosLayoutProps;

/**
 * The one Prospectos table (Proyectos has a single experience): Proyecto,
 * Cliente, Estado, Valor estimado, Responsable, Última actividad, Próximo
 * paso and row actions, with a quick-add first row. Entry point of the
 * Prospectos area; for now it renders the current default view.
 */
export function ProspectosView(props: ProspectosViewProps) {
  return <ProspectosVisualLayout {...props} />;
}
