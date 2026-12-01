import type { ReactNode } from "react";

import { ProspectStageBadge } from "@/components/widgets/prospectos-parts";
import type { ProspectStage } from "@/lib/types/proyectos-v2";

/** The heading of a stage group (Visual): the Estado badge and how many prospects it holds. */
export function StageHeading({ stage, count }: { stage: ProspectStage; count: number }): ReactNode {
  return (
    <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
      <ProspectStageBadge stage={stage} />
      <span className="font-mono text-xs font-normal text-muted-foreground">{count}</span>
    </h3>
  );
}
