import type { PersonaVacaciones } from "@/lib/types/talentos-v2";

/**
 * Clientes/Talentos v2 contract stub (#1282): Vacaciones: period chip, ring with the available days, totals and Próxima ausencia. Renders nothing for now.
 */
export type VacacionesCardProps = {
  vacaciones: PersonaVacaciones;
  className?: string;
};

export function VacacionesCard(props: VacacionesCardProps) {
  void props;
  return null;
}
