"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/shadcn/chart";

/**
 * Stacked bars of hours per location and day (Personas › Ubicaciones, #1193),
 * a fixed color per location kind. Kept in its own module so recharts loads
 * as a separate chunk (see `./lazy-location`). The legend is plain markup
 * under the chart, as in `AreaSeriesChart`; a visually hidden table of the
 * same figures sits beside it in the report for assistive tech.
 */
export type LocationHoursChartProps = {
  config: ChartConfig;
  rows: Array<Record<string, string | number>>;
  series: string[];
};

export default function LocationHoursChart({ config, rows, series }: LocationHoursChartProps) {
  return (
    <div className="flex h-64 w-full flex-col">
      <ChartContainer config={config} className="aspect-auto min-h-0 w-full flex-1">
        <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
          <YAxis allowDecimals tickLine={false} axisLine={false} width={32} />
          <ChartTooltip content={<ChartTooltipContent indicator="dot" />} />
          {series.map((key) => (
            <Bar key={key} dataKey={key} stackId="hours" fill={`var(--color-${key})`} isAnimationActive={false} />
          ))}
        </BarChart>
      </ChartContainer>
      <div data-slot="chart-legend" className="flex flex-wrap items-center justify-center gap-4 pt-3 text-xs">
        {series.map((key) => (
          <div key={key} className="flex items-center gap-1.5">
            <div className="h-2 w-2 shrink-0 rounded-[2px]" style={{ backgroundColor: config[key]?.color }} />
            {config[key]?.label}
          </div>
        ))}
      </div>
    </div>
  );
}
