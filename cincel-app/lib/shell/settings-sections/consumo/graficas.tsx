/**
 * Settings section of /ajustes/consumo (#1189): tokens per day and tokens per function. `canViewUsage`
 * (Administrador by default). Renders inside `ConsumoClient`.
 */
import { ConsumoGraficas } from "@/components/ajustes/ConsumoSections";
import { canViewUsage } from "@/lib/auth/permissions";
import type { SettingsSectionEntry } from "@/lib/shell/settings-sections";

export const consumoGraficasSection: SettingsSectionEntry = {
  page: "consumo",
  name: "graficas",
  order: 30,
  visible: (user) => canViewUsage(user),
  Component: ConsumoGraficas,
};
