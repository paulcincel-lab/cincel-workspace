import type { ClienteRow } from "@/lib/types/clientes-v2";

/**
 * Clientes/Talentos v2 contract stub (#1270): the clients table (thumb, name and razón social, giro, proyectos, último proyecto, estado badge, relación desde, row menu). Renders nothing for now.
 */
export type ClientesTableProps = {
  rows: ClienteRow[];
  nextCursor: string | null;
  onLoadMore?: (cursor: string) => void;
  className?: string;
};

export function ClientesTable(props: ClientesTableProps) {
  void props;
  return null;
}
