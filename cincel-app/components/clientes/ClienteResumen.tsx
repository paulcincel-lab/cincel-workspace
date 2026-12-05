import type { ClienteFicha } from "@/lib/types/clientes-v2";

/**
 * Clientes/Talentos v2 contract stub (#1275): the Resumen tab: Información del cliente, Contactos principales, Relación con Cincel, Proyectos, Documentos and Notas y seguimiento. Renders nothing for now.
 */
export type ClienteResumenProps = {
  ficha: ClienteFicha;
  className?: string;
};

export function ClienteResumen(props: ClienteResumenProps) {
  void props;
  return null;
}
