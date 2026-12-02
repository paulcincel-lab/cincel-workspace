/**
 * Settings sections of /ajustes/consumo (#1189). The page imports this list
 * instead of the whole registry, so its bundle only carries its own section
 * components. The visibility and limits sections of #1190 and #1191 join it
 * with an order above 50.
 */
import type { SettingsSectionEntry } from "@/lib/shell/settings-sections";

import { consumoAlertasSection } from "./alertas";
import { consumoFiltrosSection } from "./filtros";
import { consumoGraficasSection } from "./graficas";
import { consumoIndicadoresSection } from "./indicadores";
import { consumoPersonasSection } from "./personas";
import { consumoVisibilidadSection } from "./visibilidad";

export const CONSUMO_SECTIONS: readonly SettingsSectionEntry[] = [
  consumoFiltrosSection,
  consumoIndicadoresSection,
  consumoGraficasSection,
  consumoPersonasSection,
  consumoAlertasSection,
  consumoVisibilidadSection,
];
