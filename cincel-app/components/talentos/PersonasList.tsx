import type { PersonaCardData } from "@/lib/types/talentos-v2";

/**
 * Clientes/Talentos v2 contract stub (#1280): the list view of the overview, with the same fields as the cards. Renders nothing for now.
 */
export type PersonasListProps = {
  people: PersonaCardData[];
  className?: string;
};

export function PersonasList(props: PersonasListProps) {
  void props;
  return null;
}
