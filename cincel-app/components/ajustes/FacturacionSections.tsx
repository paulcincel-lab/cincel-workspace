"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useState } from "react";

import { SettingsSection } from "@/components/patterns/SettingsSection";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/shadcn/alert";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button, buttonVariants } from "@/components/ui/shadcn/button";
import type { ChartConfig } from "@/components/ui/shadcn/chart";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { LazyBarSeriesChart } from "@/components/widgets/charts/lazy";
import { refreshBillingAction } from "@/lib/actions/billing-actions";
import { formatAgo, formatMonthYear, formatMxn, formatPeriod, formatShortDate } from "@/lib/billing/format";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { ajustesFacturacionOptions } from "@/lib/query/options/ajustes";
import type { BillingInvoiceRow } from "@/lib/types/billing";
import { cn } from "@/lib/utils";

/**
 * The sections of Ajustes › Facturación (#1188). Each reads the hydrated page
 * data (`qk.ajustes.page("facturacion")`), is registered in
 * `lib/shell/settings-sections/facturacion/*` and renders inside
 * `FacturacionClient`. MXN amounts and short dates come from
 * `lib/billing/format`; colors only from tokens.
 */

/** Refreshes the service's answers now; shared by "Actualizar" and "Reintentar". */
function useRefreshBilling() {
  return useActionMutation(refreshBillingAction, {
    invalidate: [qk.ajustes.page("facturacion")],
    successToast: "Datos actualizados",
  });
}

export const OFFLINE_TITLE = "No pudimos conectar con el servicio de facturación.";

/** Source line, connection badge, "Actualizar", and the offline notice with "Reintentar". */
export function FacturacionEstado() {
  const { data } = useSuspenseQuery(ajustesFacturacionOptions());
  const refresh = useRefreshBilling();
  const [now] = useState(() => new Date());
  const offline = data.connection === "offline";
  const ago = data.fetchedAt ? formatAgo(data.fetchedAt, now) : null;

  return (
    <div data-slot="facturacion-estado" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-[13px] text-muted-foreground">
          Datos del servicio de facturación
          {ago ? (
            <>
              {" · actualizado "}
              <span suppressHydrationWarning>{ago}</span>
            </>
          ) : null}
        </p>
        <Badge variant={offline ? "warning" : "success"}>{offline ? "Sin conexión" : "Conectado"}</Badge>
        <Button type="button" variant="outline" size="sm" disabled={refresh.isPending} onClick={() => refresh.mutate(undefined)}>
          {refresh.isPending ? "Actualizando…" : "Actualizar"}
        </Button>
      </div>
      {offline ? (
        <Alert>
          <AlertTitle>Sin conexión</AlertTitle>
          <AlertDescription>
            {ago
              ? `${OFFLINE_TITLE} Mostramos los últimos datos guardados (${ago}).`
              : `${OFFLINE_TITLE} Todavía no hay datos guardados.`}
            <div className="mt-2">
              <Button type="button" variant="outline" size="sm" disabled={refresh.isPending} onClick={() => refresh.mutate(undefined)}>
                Reintentar
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div data-slot="facturacion-kpi" className="flex min-w-0 flex-col gap-1 rounded-[10px] bg-muted px-3.5 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate text-lg font-semibold text-foreground tabular-nums">{value}</dd>
      {hint ? <dd className="text-xs text-muted-foreground">{hint}</dd> : null}
    </div>
  );
}

/** Plan actual, Periodo, Costo del periodo a la fecha, Proyección al cierre, Próximo cobro. */
export function FacturacionKpis() {
  const { data } = useSuspenseQuery(ajustesFacturacionOptions());
  return (
    <SettingsSection title="Resumen" level={3}>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Kpi label="Plan actual" value={data.planName ?? "Sin plan"} />
        <Kpi label="Periodo" value={formatPeriod(data.period)} />
        <Kpi label="Costo del periodo a la fecha" value={formatMxn(data.costToDateMxn)} hint="MXN" />
        <Kpi label="Proyección al cierre" value={formatMxn(data.projectionMxn)} hint="MXN" />
        <Kpi label="Próximo cobro" value={formatShortDate(data.nextChargeOn)} />
      </dl>
    </SettingsSection>
  );
}

const DAILY_CONFIG = { value: { label: "Costo", color: "var(--chart-1)" } } satisfies ChartConfig;

/** "Costo por día": one bar per day of the period. */
export function FacturacionCostoDia() {
  const { data } = useSuspenseQuery(ajustesFacturacionOptions());
  const rows = data.daily.map((d) => ({ label: formatShortDate(d.day), value: d.costMxn }));
  return (
    <SettingsSection title="Costo por día" description="Costo diario del periodo en MXN." level={3}>
      {rows.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Todavía no hay consumo en este periodo.</p>
      ) : (
        <LazyBarSeriesChart
          config={DAILY_CONFIG}
          rows={rows}
          formatTick={formatMxn}
          ariaLabel={`Costo por día del periodo ${formatPeriod(data.period)}`}
        />
      )}
    </SettingsSection>
  );
}

/** "Desglose del periodo": quantity, unit price and subtotal per line, plus the total. */
export function FacturacionDesglose() {
  const { data } = useSuspenseQuery(ajustesFacturacionOptions());
  return (
    <SettingsSection title="Desglose del periodo" level={3}>
      {data.lines.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">El servicio todavía no reporta conceptos para este periodo.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Concepto</TableHead>
              <TableHead scope="col" className="text-right">Cantidad</TableHead>
              <TableHead scope="col" className="text-right">Precio unitario</TableHead>
              <TableHead scope="col" className="text-right">Subtotal</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.lines.map((line) => (
              <TableRow key={line.label}>
                <TableCell className="font-medium">{line.label}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {line.quantity === null ? "—" : new Intl.NumberFormat("es-MX").format(line.quantity)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {line.unitPriceMxn === null ? "—" : formatMxn(line.unitPriceMxn)}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatMxn(line.amountMxn)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={3} className="font-medium">
                Total
              </TableCell>
              <TableCell className="text-right font-semibold tabular-nums">{formatMxn(data.totalMxn)}</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      )}
    </SettingsSection>
  );
}

const INVOICE_STATUS: Record<BillingInvoiceRow["status"], { label: string; variant: "success" | "warning" | "destructive" }> = {
  pagada: { label: "Pagada", variant: "success" },
  pendiente: { label: "Pendiente", variant: "warning" },
  vencida: { label: "Vencida", variant: "destructive" },
};

/** `/api/facturacion/facturas/<id>/pdf`: the server route checks admin and proxies the file. */
export function invoicePdfHref(id: string): string {
  return `/api/facturacion/facturas/${encodeURIComponent(id)}/pdf`;
}

/** "Facturas": folio, period, issue date, amount, status and the PDF. */
export function FacturacionFacturas() {
  const { data } = useSuspenseQuery(ajustesFacturacionOptions());
  return (
    <SettingsSection title="Facturas" level={3}>
      {data.invoices.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Todavía no hay facturas.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Folio</TableHead>
              <TableHead scope="col">Periodo</TableHead>
              <TableHead scope="col">Emitida</TableHead>
              <TableHead scope="col" className="text-right">Monto</TableHead>
              <TableHead scope="col">Estado</TableHead>
              <TableHead scope="col">PDF</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.invoices.map((invoice) => {
              const status = INVOICE_STATUS[invoice.status];
              return (
                <TableRow key={invoice.id}>
                  <TableCell className="font-medium">{invoice.id}</TableCell>
                  <TableCell>{formatMonthYear(invoice.issuedOn)}</TableCell>
                  <TableCell>{formatShortDate(invoice.issuedOn)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMxn(invoice.totalMxn)}</TableCell>
                  <TableCell>
                    <Badge variant={status.variant}>{status.label}</Badge>
                  </TableCell>
                  <TableCell>
                    {invoice.hasPdf ? (
                      <a
                        href={invoicePdfHref(invoice.id)}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Descargar PDF de la factura ${invoice.id}`}
                        className={cn(buttonVariants({ variant: "link", size: "sm" }), "px-0")}
                      >
                        PDF
                      </a>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </SettingsSection>
  );
}

/** "Método de pago y datos fiscales": read only, managed in the billing service. */
export function FacturacionPago() {
  const { data } = useSuspenseQuery(ajustesFacturacionOptions());
  return (
    <SettingsSection
      title="Método de pago y datos fiscales"
      description="Cincel no guarda datos de tarjetas. El método de pago y los datos fiscales se administran en el servicio de facturación."
      level={3}
    >
      {data.portalUrl ? (
        <div>
          <a
            href={data.portalUrl}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}
          >
            Administrar en el servicio de facturación
            <ExternalLink aria-hidden="true" />
            <span className="sr-only">(se abre en una pestaña nueva)</span>
          </a>
        </div>
      ) : null}
    </SettingsSection>
  );
}
