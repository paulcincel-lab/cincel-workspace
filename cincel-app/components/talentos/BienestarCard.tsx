import type { PersonaBienestarData } from "@/lib/types/talentos-v2";

/**
 * Clientes/Talentos v2 contract stub (#1286): Bienestar Cincel: the person's prestaciones and their editor for `canManagePeople`. Renders nothing for now.
 */
export type BienestarCardProps = {
  staffId: string;
  data: PersonaBienestarData;
  canEdit: boolean;
  className?: string;
};

export function BienestarCard(props: BienestarCardProps) {
  void props;
  return null;
}
