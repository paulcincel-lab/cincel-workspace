/**
 * Proyectos v2 contract stub (#1197; #1199 owns the body): a KPI with a
 * 56 px server-side SVG sparkline, composed from `KpiWidget` and `Sparkline`.
 * The final props are fixed here; the stub renders nothing.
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

export function TrendCard(props: TrendCardProps) {
  void props;
  return null;
}
