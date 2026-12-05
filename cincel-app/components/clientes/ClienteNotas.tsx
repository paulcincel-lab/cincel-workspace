import type { ClienteNota } from "@/lib/types/clientes-v2";

/**
 * Clientes/Talentos v2 contract stub (#1276): Notas y seguimiento: the latest notes in the Resumen card and the full log in the Notas tab, with "+ Agregar nota". Renders nothing for now.
 */
export type ClienteNotasProps = {
  clientId: string;
  /** The notes to show; the Resumen card passes the latest 3. */
  notes: ClienteNota[];
  total: number;
  variant: "card" | "tab";
};

export function ClienteNotas(props: ClienteNotasProps) {
  void props;
  return null;
}
