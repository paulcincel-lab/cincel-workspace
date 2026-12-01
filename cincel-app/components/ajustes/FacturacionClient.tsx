"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/shadcn/alert";
import { ajustesFacturacionOptions } from "@/lib/query/options/ajustes";

export const FACTURACION_TITLE = "Facturación";
export const NOT_CONFIGURED_TITLE = "El servicio de facturación no está configurado";
export const NOT_CONFIGURED_TEXT =
  "Cuando el servicio esté conectado, aquí verás el costo del despacho, el desglose del periodo y las facturas.";

/**
 * Ajustes › Facturación (#1188): the heading ("AJUSTES · ADMINISTRACIÓN",
 * "Facturación", "Solo administradores") and the visible sections. While the
 * service is not configured only a clear notice shows. The page hydrated
 * `qk.ajustes.page("facturacion")`.
 */
export function FacturacionClient({ children }: { children?: ReactNode }) {
  const { data } = useSuspenseQuery(ajustesFacturacionOptions());
  return (
    <div className="flex flex-col gap-4">
      <div data-slot="admin-page-heading" className="flex flex-col gap-1">
        <p className="font-mono text-[11px] font-medium tracking-[.08em] text-muted-foreground uppercase">
          Ajustes · Administración
        </p>
        <h2 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-foreground">
          {FACTURACION_TITLE}
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-foreground">Solo administradores</span>
        </h2>
        <p className="text-[13.5px] text-muted-foreground">Lo que cuesta el despacho, según el servicio de facturación.</p>
      </div>
      {data.connection === "unconfigured" ? (
        <Alert>
          <AlertTitle>{NOT_CONFIGURED_TITLE}</AlertTitle>
          <AlertDescription>{NOT_CONFIGURED_TEXT}</AlertDescription>
        </Alert>
      ) : (
        children
      )}
    </div>
  );
}
