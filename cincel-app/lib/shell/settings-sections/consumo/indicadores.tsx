/**
 * Settings section of /ajustes/consumo (#1189): tokens, estimated cost, active people and the monthly limit. `canViewUsage`
 * (Administrador by default). Renders inside `ConsumoClient`.
 */
import { ConsumoIndicadores } from "@/components/ajustes/ConsumoSections";
import { canViewUsage } from "@/lib/auth/permissions";
import type { SettingsSectionEntry } from "@/lib/shell/settings-sections";

export const consumoIndicadoresSection: SettingsSectionEntry = {
  page: "consumo",
  name: "indicadores",
  order: 20,
  visible: (user) => canViewUsage(user),
  Component: ConsumoIndicadores,
};
