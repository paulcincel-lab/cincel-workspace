import type { PersonaSkillsData } from "@/lib/types/talentos-v2";

/**
 * Clientes/Talentos v2 contract stub (#1283): Habilidades: chips with add, remove and reorder, and suggestions. Renders nothing for now.
 */
export type HabilidadesCardProps = {
  staffId: string;
  data: PersonaSkillsData;
  canEdit: boolean;
  className?: string;
};

export function HabilidadesCard(props: HabilidadesCardProps) {
  void props;
  return null;
}
