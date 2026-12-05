import type { ArchivadosFilters } from "@/lib/types/clientes-v2";

/**
 * Clientes/Talentos v2 contract stub (#1272): Archivados: the note, search, Giro filter and the table with "Restaurar". Renders nothing for now.
 */
export type ArchivadosViewProps = {
  filters: ArchivadosFilters;
  className?: string;
};

export function ArchivadosView(props: ArchivadosViewProps) {
  void props;
  return null;
}
