import type { ReactNode } from "react";

/**
 * Proyectos v2 contract stub (#1197; #1201 owns the body): the hero of
 * `ResumenVisualLayout` lifted into a widget: the progress ring, Etapa actual
 * with its fase, the etapa bar, "Siguiente" and the abiertas and vencidas
 * chips. Renders nothing for now.
 */
export type ProjectProgressCardProps = {
  /** 0 to 100. */
  progress: number;
  etapa: { name: string; colorSlot: number | null; fase: string | null } | null;
  next: { label: string; date: string | null } | null;
  open: number;
  overdue: number;
  /** Extra content under the card body. */
  footer?: ReactNode;
  className?: string;
};

export function ProjectProgressCard(props: ProjectProgressCardProps) {
  void props;
  return null;
}
