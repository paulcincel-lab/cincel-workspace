import type { ClientesFilters } from "@/lib/types/clientes-v2";

/**
 * Clientes/Talentos v2 contract stub (#1270): Clientes activos: header with "Nuevo registro", SectionTabs, KPI tiles, FilterBar and the table (table only, no grid or list toggle). Renders nothing for now.
 */
export type ClientesViewProps = {
  filters: ClientesFilters;
  className?: string;
};

export function ClientesView(props: ClientesViewProps) {
  void props;
  return null;
}
