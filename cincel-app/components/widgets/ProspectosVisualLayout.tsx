"use client";

import type { ReactNode } from "react";

import { EmptyState } from "@/components/shell/EmptyState";
import { Card, CardContent } from "@/components/ui/shadcn/card";
import { ProjectThumb } from "@/components/widgets/ProjectThumb";
import {
  PROSPECTOS_COPY,
  ProspectNextStep,
  prospectKindLabel,
  type ProspectosLayoutProps,
} from "@/components/widgets/prospectos-parts";
import { RowActionsMenu } from "@/components/widgets/RowActionsMenu";
import { StageHeading } from "@/components/widgets/prospectos-stage-heading";
import { formatProspectValue, groupByStage } from "@/lib/proyectos-v2/prospectos";
import { PROSPECT_STAGE_LABEL } from "@/lib/types/proyectos-v2";
import { cn } from "@/lib/utils";

/**
 * Prospectos, Visual (#1211): one card per prospect, grouped by Estado under
 * a heading with its count. The quick-add card sits above the groups; the ⋯
 * menu on each card edits, promotes or deletes. Cards are not links.
 */
export function ProspectosVisualLayout(props: ProspectosLayoutProps): ReactNode {
  const { rows, totalCount, recentIds, actions } = props;
  const indexOf = new Map(rows.map((row, index) => [row.id, index]));
  return (
    <div data-slot="prospectos-visual" className="flex min-w-0 flex-col gap-6">
      {props.quickAdd("card")}
      {rows.length === 0 ? (
        <EmptyState
          title={totalCount === 0 ? PROSPECTOS_COPY.empty : PROSPECTOS_COPY.noMatch}
          description={totalCount === 0 ? PROSPECTOS_COPY.emptyHint : undefined}
        />
      ) : (
        groupByStage(rows)
          .filter((group) => group.rows.length > 0)
          .map((group) => (
            <section key={group.stage} aria-label={PROSPECT_STAGE_LABEL[group.stage]} className="flex min-w-0 flex-col gap-3">
              <StageHeading stage={group.stage} count={group.rows.length} />
              <ul className="grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-3 p-0">
                {group.rows.map((row) => (
                  <li key={row.id} className="min-w-0">
                    <Card
                      data-prospect-id={row.id}
                      className={cn("group/row h-full", recentIds.includes(row.id) && "row-new")}
                    >
                      <CardContent className="flex flex-col gap-3">
                        <div className="flex items-start gap-3">
                          <ProjectThumb name={row.name} src={row.coverUrl} />
                          <div className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate font-semibold text-foreground">{row.name}</span>
                            <span className="truncate text-xs text-muted-foreground">
                              {[prospectKindLabel(row), row.clientName].filter(Boolean).join(" · ") || PROSPECTOS_COPY.noClient}
                            </span>
                          </div>
                          <RowActionsMenu rowLabel={row.name} actions={actions(row, indexOf.get(row.id) ?? 0)} />
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-lg font-semibold tabular-nums">
                            {formatProspectValue(row.estimatedValueMxn)}
                          </span>
                          <span className="truncate text-xs text-muted-foreground">
                            {row.managerName ?? PROSPECTOS_COPY.noManager}
                          </span>
                        </div>
                        <div className="min-w-0 text-[12.5px]">
                          <ProspectNextStep row={row} />
                        </div>
                      </CardContent>
                    </Card>
                  </li>
                ))}
              </ul>
            </section>
          ))
      )}
    </div>
  );
}
