import type { PersonasOverviewFilters } from "@/lib/types/talentos-v2";

/**
 * Clientes/Talentos v2 contract stub (#1280): the Personas overview: área tiles, Activos ring, filter bar, and the cards or list. Renders nothing for now.
 */
export type PersonasOverviewViewProps = {
  filters: PersonasOverviewFilters;
  className?: string;
};

export function PersonasOverviewView(props: PersonasOverviewViewProps) {
  void props;
  return null;
}
