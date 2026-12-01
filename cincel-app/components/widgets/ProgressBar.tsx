import { Progress, type ProgressTone } from "@/components/ui/shadcn/progress";
import { clampPercent } from "@/lib/proyectos-v2/progress-tone";
import { cn } from "@/lib/utils";

export type ProgressBarProps = {
  /** 0-100. */
  value: number;
  /** Etapa tone (see `progressToneForEtapa`). */
  tone?: ProgressTone;
  /** Accessible name of the bar, e.g. "Avance de Casa Lomas". */
  label: string;
  className?: string;
};

/** A thin etapa-toned progress bar with the mono percentage beside it. */
export function ProgressBar({ value, tone = "neutral", label, className }: ProgressBarProps) {
  const pct = clampPercent(value);
  return (
    <div data-slot="progress-bar" className={cn("flex items-center gap-2", className)}>
      <Progress value={pct} tone={tone} aria-label={label} className="min-w-16 flex-1" />
      <span data-slot="progress-bar-value" className="w-9 shrink-0 text-right font-mono text-xs tabular-nums">
        {pct}%
      </span>
    </div>
  );
}
