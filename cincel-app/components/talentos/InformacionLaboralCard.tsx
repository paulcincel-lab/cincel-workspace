import type { PersonaPerfil } from "@/lib/types/talentos-v2";

/**
 * Clientes/Talentos v2 contract stub (#1282): Información laboral: antigüedad, fecha de ingreso, tipo de contrato, área and reporta a. Renders nothing for now.
 */
export type InformacionLaboralCardProps = {
  perfil: Pick<PersonaPerfil, "id" | "area" | "puesto" | "laboral" | "can">;
  className?: string;
};

export function InformacionLaboralCard(props: InformacionLaboralCardProps) {
  void props;
  return null;
}
