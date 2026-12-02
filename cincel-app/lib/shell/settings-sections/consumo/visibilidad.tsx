/**
 * Settings section of /ajustes/consumo (#1190): who can see their own usage (policy and per-person overrides).
 * Administrador only, because the loader and the actions are. Renders inside `ConsumoClient`.
 */
import { ConsumoVisibilidadSection } from "@/components/ajustes/ConsumoVisibilidadSection";
import { isSettingsAdministrator } from "@/lib/auth/ajustes-segments";
import type { SettingsSectionEntry } from "@/lib/shell/settings-sections";

export const consumoVisibilidadSection: SettingsSectionEntry = {
  page: "consumo",
  name: "visibilidad",
  order: 60,
  visible: (user) => isSettingsAdministrator(user),
  Component: ConsumoVisibilidadSection,
};
