/**
 * Settings section of /ajustes/consumo (#1191): monthly token limits and alerts for the workspace and per
 * person. Administrators only (`isSettingsAdministrator`); the page prefetches `usageLimitsOptions()` for it.
 */
import { ConsumoAlertasCard } from "@/components/ajustes/ConsumoAlertasCard";
import { isSettingsAdministrator } from "@/lib/auth/ajustes-segments";
import type { SettingsSectionEntry } from "@/lib/shell/settings-sections";

export const consumoAlertasSection: SettingsSectionEntry = {
  page: "consumo",
  name: "alertas",
  order: 60,
  visible: (user) => isSettingsAdministrator(user),
  Component: ConsumoAlertasCard,
};
