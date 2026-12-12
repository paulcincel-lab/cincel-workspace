/**
 * Settings section "Abrir tareas" of /ajustes/apariencia (#1301): Panel lateral
 * or Ventana emergente. Every staff member sees it; "Hacer predeterminado"
 * shows only to whoever can manage the appearance.
 */
import { AparienciaAbrirTareasSection } from "@/components/ajustes/AbrirTareasSection";
import type { SettingsSectionEntry } from "@/lib/shell/settings-sections";

export const aparienciaAbrirTareasSection: SettingsSectionEntry = {
  page: "apariencia",
  name: "abrir-tareas",
  order: 60,
  visible: () => true,
  Component: AparienciaAbrirTareasSection,
};
