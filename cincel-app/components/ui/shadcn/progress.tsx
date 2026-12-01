import * as React from "react"
import { Progress as ProgressPrimitive } from "@base-ui/react/progress"

import { cn } from "@/lib/utils"

/** Etapa tone: a chart slot (1..5) fill on its tint, or neutral for etapas outside the five slots. */
export type ProgressTone = 1 | 2 | 3 | 4 | 5 | "neutral"

/** Literal strings so Tailwind picks them up. */
const TONE_TRACK: Record<ProgressTone, string> = {
  1: "bg-chart-1/15",
  2: "bg-chart-2/15",
  3: "bg-chart-3/15",
  4: "bg-chart-4/15",
  5: "bg-chart-5/15",
  neutral: "bg-muted",
}

const TONE_FILL: Record<ProgressTone, string> = {
  1: "bg-chart-1",
  2: "bg-chart-2",
  3: "bg-chart-3",
  4: "bg-chart-4",
  5: "bg-chart-5",
  neutral: "bg-muted-foreground",
}

function Progress({
  tone,
  className,
  trackClassName,
  indicatorClassName,
  value,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & {
  trackClassName?: string
  indicatorClassName?: string
  /** Etapa tone: fill `chart-N` on `chart-N` at low opacity; omitted keeps the default look. */
  tone?: ProgressTone
}) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      className={cn("relative w-full", className)}
      {...props}
    >
      <ProgressPrimitive.Track
        data-slot="progress-track"
        className={cn("relative h-2 w-full overflow-hidden rounded-full", tone ? TONE_TRACK[tone] : "bg-muted", trackClassName)}
      >
        <ProgressPrimitive.Indicator
          data-slot="progress-indicator"
          className={cn(
            "h-full transition-all duration-300 ease-out data-[state=indeterminate]:animate-pulse",
            tone ? TONE_FILL[tone] : "bg-primary",
            indicatorClassName
          )}
        />
      </ProgressPrimitive.Track>
    </ProgressPrimitive.Root>
  )
}

export { Progress }
