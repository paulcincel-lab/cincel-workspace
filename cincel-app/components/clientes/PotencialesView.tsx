import type { PotencialesFilters } from "@/lib/types/clientes-v2";

/**
 * Clientes/Talentos v2 contract stub (#1271): Potenciales: KPIs, filters and the table; no page for a single potencial. Renders nothing for now.
 */
export type PotencialesViewProps = {
  filters: PotencialesFilters;
  className?: string;
};

export function PotencialesView(props: PotencialesViewProps) {
  void props;
  return null;
}
