/**
 * Settings section of /ajustes/consumo (#1189): usage per person with the daily detail. `canViewUsage`
 * (Administrador by default). Renders inside `ConsumoClient`.
 */
import { ConsumoPersonas } from "@/components/ajustes/ConsumoSections";
import { canViewUsage } from "@/lib/auth/permissions";
import type { SettingsSectionEntry } from "@/lib/shell/settings-sections";

export const consumoPersonasSection: SettingsSectionEntry = {
  page: "consumo",
  name: "personas",
  order: 40,
  visible: (user) => canViewUsage(user),
  Component: ConsumoPersonas,
};
