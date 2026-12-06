import type { PersonaReviewsData } from "@/lib/types/talentos-v2";

/**
 * Clientes/Talentos v2 contract stub (#1287): Evaluaciones: the latest review, the list of all and the form to create or edit one. Renders nothing for now.
 */
export type EvaluacionesCardProps = {
  staffId: string;
  data: PersonaReviewsData;
  className?: string;
};

export function EvaluacionesCard(props: EvaluacionesCardProps) {
  void props;
  return null;
}
