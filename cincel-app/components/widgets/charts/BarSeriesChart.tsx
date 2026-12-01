"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/shadcn/chart";

/**
 * A single-series bar chart following the Cincel chart rules: horizontal grid
 * lines only, one Y axis, the series in `chart-1`. Kept in its own module so
 * recharts loads as a separate chunk (see `./lazy`).
 */
export type BarSeriesChartProps = {
  config: ChartConfig;
  rows: Array<{ label: string; value: number }>;
  /** Formats the Y axis ticks. */
  formatTick?: (value: number) => string;
  /** Names the chart for assistive technology. */
  ariaLabel: string;
};

export default function BarSeriesChart({ config, rows, formatTick, ariaLabel }: BarSeriesChartProps) {
  return (
    <div role="img" aria-label={ariaLabel} className="h-56 w-full">
      <ChartContainer config={config} className="aspect-auto size-full">
        <BarChart accessibilityLayer data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={56}
            tickFormatter={formatTick ? (value: number) => formatTick(value) : undefined}
          />
          <ChartTooltip content={<ChartTooltipContent hideIndicator />} />
          <Bar dataKey="value" fill="var(--color-value)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
    </div>
  );
}
