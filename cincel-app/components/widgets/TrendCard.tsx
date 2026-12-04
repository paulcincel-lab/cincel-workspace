import { Badge } from "@/components/ui/shadcn/badge";
import { hasSparklineData, Sparkline } from "@/components/widgets/Sparkline";
import { formatSignedDelta } from "@/lib/metrics/series";
import { cn } from "@/lib/utils";

/**
 * A KPI with a compact sparkline beside the value (same row height as the KPI tiles): label, value, a change pill or a unit
 * ("MXN"). Server component; the sparkline is an SVG with an `aria-label`
 * that states the range.
 */
export type TrendCardProps = {
  label: string;
  /** The formatted value, e.g. "$ 12.4 M". */
  value: string;
  /** A unit shown next to the value, e.g. "MXN". */
  unit?: string;
  /** Percent change for the `ChangePill`; null or omitted shows none. */
  changePct?: number | null;
  points: Array<{ on: string; value: number }>;
  /** Spoken range of the sparkline for its `aria-label`, e.g. "últimos 6 meses". */
  rangeLabel: string;
  className?: string;
};

/** The sparkline's spoken label: what it shows, its range and the values. */
export function trendLabel(label: string, rangeLabel: string, values: number[]): string {
  return `Tendencia de ${label}, ${rangeLabel}: ${values.join(", ")}`;
}

function ChangePill({ pct }: { pct: number }) {
  const rounded = Math.round(pct * 10) / 10;
  const tone = rounded === 0 ? "neutral" : rounded > 0 ? "good" : "bad";
  return (
    <Badge
      data-slot="trend-change"
      data-tone={tone}
      variant={tone === "good" ? "success" : tone === "bad" ? "destructive" : "outline"}
    >
      {`${formatSignedDelta(rounded)} %`}
    </Badge>
  );
}

export function TrendCard({ label, value, unit, changePct, points, rangeLabel, className }: TrendCardProps) {
  const values = points.map((p) => p.value);
  return (
    <div
      data-slot="trend-card"
      className={cn("flex flex-col gap-2.5 rounded-lg border border-border bg-card px-5 py-[18px] shadow-sm", className)}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-medium text-muted-foreground">{label}</span>
        {changePct !== null && changePct !== undefined ? <ChangePill pct={changePct} /> : null}
      </div>
      <div className="flex items-end justify-between gap-3">
        <div className="flex items-baseline gap-1.5">
          <span data-slot="kpi-value" className="font-mono text-[30px] leading-none font-semibold tracking-[-0.02em] tabular-nums">
            {value}
          </span>
          {unit ? (
            <span data-slot="trend-unit" className="text-xs text-muted-foreground">
              {unit}
            </span>
          ) : null}
        </div>
        {hasSparklineData(values) ? (
          <Sparkline
            points={values}
            label={trendLabel(label, rangeLabel, values)}
            width={120}
            height={32}
            area
            endDot
            strokeWidth={2}
            className="h-8 w-28 text-foreground"
          />
        ) : null}
      </div>
    </div>
  );
}
