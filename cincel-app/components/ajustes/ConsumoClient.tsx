import type { ReactNode } from "react";

import { AdminPageHeading } from "@/components/ajustes/AdminFields";

export const CONSUMO_TITLE = "Consumo";
export const CONSUMO_DESCRIPTION =
  "Cuántos tokens usa el despacho, quién los usa, en qué función y con qué modelo, y qué tan cerca está del límite mensual.";

/**
 * Ajustes › Consumo (#1189): the admin heading and the visible sections of
 * `lib/shell/settings-sections/consumo/*`, one under the other. Each section
 * reads the report of the filters in the URL (`qk.consumo.all` › `report`),
 * which the page prefetched and hydrated.
 */
export function ConsumoClient({ children }: { children?: ReactNode }) {
  return (
    <div data-slot="consumo" className="flex flex-col gap-6">
      <AdminPageHeading title={CONSUMO_TITLE} description={CONSUMO_DESCRIPTION} />
      {children}
    </div>
  );
}
