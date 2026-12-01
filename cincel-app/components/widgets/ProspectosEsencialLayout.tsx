"use client";

import type { ReactNode } from "react";

import { EmptyState } from "@/components/shell/EmptyState";
import {
  PROSPECTOS_COPY,
  ProspectNextStep,
  ProspectStageBadge,
  prospectKindLabel,
  type ProspectosLayoutProps,
} from "@/components/widgets/prospectos-parts";
import { RowActionsMenu } from "@/components/widgets/RowActionsMenu";
import { formatProspectValue } from "@/lib/proyectos-v2/prospectos";
import { cn } from "@/lib/utils";

/**
 * Prospectos, Esencial (#1211): soft cards, one per prospect, in a single
 * list: name and Estado, then client, value and Próximo paso as plain text.
 * No thumbnails. The quick-add card is the first item.
 */
export function ProspectosEsencialLayout(props: ProspectosLayoutProps): ReactNode {
  const { rows, totalCount, recentIds, actions } = props;
  return (
    <div data-slot="prospectos-esencial" className="flex min-w-0 flex-col gap-3">
      {props.quickAdd("card")}
      {rows.length === 0 ? (
        <EmptyState
          title={totalCount === 0 ? PROSPECTOS_COPY.empty : PROSPECTOS_COPY.noMatch}
          description={totalCount === 0 ? PROSPECTOS_COPY.emptyHint : undefined}
        />
      ) : (
        <ul className="flex list-none flex-col gap-2 p-0">
          {rows.map((row, index) => (
            <li
              key={row.id}
              data-prospect-id={row.id}
              className={cn("group/row flex min-w-0 flex-col gap-1.5 rounded-lg bg-muted/50 px-4 py-3", recentIds.includes(row.id) && "row-new")}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-semibold text-foreground">{row.name}</span>
                <ProspectStageBadge stage={row.stage} />
                <RowActionsMenu rowLabel={row.name} actions={actions(row, index)} />
              </div>
              <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                {[prospectKindLabel(row), row.clientName ?? PROSPECTOS_COPY.noClient].filter(Boolean).map((t) => (
                  <span key={t}>{t}</span>
                ))}
                <span className="font-mono">{formatProspectValue(row.estimatedValueMxn)}</span>
                <span>{row.managerName ?? PROSPECTOS_COPY.noManager}</span>
              </p>
              <div className="min-w-0 text-[12.5px]">
                <ProspectNextStep row={row} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
