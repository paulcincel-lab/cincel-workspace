import type { PersonaCardData } from "@/lib/types/talentos-v2";

/**
 * Clientes/Talentos v2 contract stub (#1280): a person card: photo or initials, name, puesto, área chip, menu, N proyectos and carga. Renders nothing for now.
 */
export type PersonaCardProps = {
  person: PersonaCardData;
  className?: string;
};

export function PersonaCard(props: PersonaCardProps) {
  void props;
  return null;
}
