/**
 * Settings section of /ajustes/consumo (#1189): the filters (periodo, persona, función, modelo) and the CSV export. `canViewUsage`
 * (Administrador by default). Renders inside `ConsumoClient`.
 */
import { ConsumoFiltros } from "@/components/ajustes/ConsumoSections";
import { canViewUsage } from "@/lib/auth/permissions";
import type { SettingsSectionEntry } from "@/lib/shell/settings-sections";

export const consumoFiltrosSection: SettingsSectionEntry = {
  page: "consumo",
  name: "filtros",
  order: 10,
  visible: (user) => canViewUsage(user),
  Component: ConsumoFiltros,
};
