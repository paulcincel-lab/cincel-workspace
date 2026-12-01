/**
 * Settings sections of /ajustes/facturacion (#1188). The page imports this
 * list instead of the whole registry. Every section needs `canViewBilling`
 * (the segment guard checks it too).
 */
import {
  FacturacionCostoDia,
  FacturacionDesglose,
  FacturacionEstado,
  FacturacionFacturas,
  FacturacionKpis,
  FacturacionPago,
} from "@/components/ajustes/FacturacionSections";
import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { canViewBilling } from "@/lib/auth/permissions";
import type { SettingsSectionEntry } from "@/lib/shell/settings-sections";
import type { ComponentType } from "react";

function section(name: string, order: number, Component: ComponentType): SettingsSectionEntry {
  return { page: "facturacion", name, order, visible: (user: AuthenticatedUser) => canViewBilling(user), Component };
}

export const FACTURACION_SECTIONS: readonly SettingsSectionEntry[] = [
  section("estado", 10, FacturacionEstado),
  section("resumen", 20, FacturacionKpis),
  section("costo-por-dia", 30, FacturacionCostoDia),
  section("desglose", 40, FacturacionDesglose),
  section("facturas", 50, FacturacionFacturas),
  section("metodo-de-pago", 60, FacturacionPago),
];
