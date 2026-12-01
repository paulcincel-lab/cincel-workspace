"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { notFound } from "next/navigation";

import { SettingsSection } from "@/components/patterns/SettingsSection";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import type { ChartConfig } from "@/components/ui/shadcn/chart";
import { KpiStrip, type KpiStripItem } from "@/components/widgets/KpiStrip";
import { LazyAreaSeriesChart } from "@/components/widgets/charts/lazy";
import type { MeteringPeriod } from "@/lib/metering/types";
import { USAGE_FEATURE_LABEL } from "@/lib/metering/types";
import { miConsumoOptions } from "@/lib/query/options/consumo-visibilidad";

const TOKENS = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 0 });
const MXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

const CHART_CONFIG = { tokens: { label: "Tokens", color: "var(--chart-1)" } } satisfies ChartConfig;

/**
 * Ajustes › Personal › Mi consumo (#1190): the signed-in person's own token
 * usage of the month. The loader returns null when the policy does not allow
 * it, and the page then 404s (there is no "ask for access" state). Cost
 * fields are present only when the admin chose "Tokens y costo estimado".
 */
export function MiConsumoClient({ period }: { period: MeteringPeriod }) {
  const { data } = useSuspenseQuery(miConsumoOptions(period));
  if (!data) notFound();

  const showCost = data.totalCostMxn !== null;
  const items: KpiStripItem[] = [
    { key: "tokens", label: "Tokens este mes", value: data.totalTokens, ...(showCost ? { secondary: MXN.format(data.totalCostMxn ?? 0) } : {}) },
    ...(data.limitTokens !== null
      ? [
          {
            key: "limite",
            label: "Límite personal",
            value: data.limitTokens,
            secondary: data.usedPct !== null ? `${data.usedPct}% usado` : undefined,
            tone: data.usedPct !== null && data.usedPct >= 100 ? ("destructive" as const) : ("default" as const),
          },
        ]
      : []),
    { key: "conversaciones", label: "Conversaciones con el asistente", value: data.conversations },
  ];
  const rows = data.byDay.map((d) => ({ label: d.day.slice(8), tokens: d.tokens }));

  return (
    <>
      <KpiStrip items={items} />
      <SettingsSection title="Tu consumo por día" level={2}>
        <LazyAreaSeriesChart config={CHART_CONFIG} rows={rows} series={[{ key: "tokens", area: true }]} />
      </SettingsSection>
      <SettingsSection title="Por función" level={2}>
        {data.byFeature.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay consumo este mes.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Función</TableHead>
                <TableHead className="text-right">Tokens</TableHead>
                {showCost ? <TableHead className="text-right">Costo estimado</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.byFeature.map((f) => (
                <TableRow key={f.feature}>
                  <TableCell>{USAGE_FEATURE_LABEL[f.feature]}</TableCell>
                  <TableCell className="text-right tabular-nums">{TOKENS.format(f.tokens)}</TableCell>
                  {showCost ? <TableCell className="text-right tabular-nums">{MXN.format(f.costMxn ?? 0)}</TableCell> : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SettingsSection>
      <p className="text-[13px] text-muted-foreground">
        Tu administrador decidió que puedes ver tu consumo. Nadie más del equipo ve estas cifras, salvo administración.
      </p>
    </>
  );
}
