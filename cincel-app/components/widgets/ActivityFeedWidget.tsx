"use client";

import Link from "next/link";

import { StyleView } from "@/components/widgets/StyleView";
import { WidgetCard } from "@/components/widgets/WidgetCard";
import type { PersonaActivityItem } from "@/lib/types/redesign";

export type ActivityFeedWidgetProps = {
  title: string;
  /** Title of the empty state shown when `items` is empty. */
  emptyTitle: string;
  items: PersonaActivityItem[];
  /** "vertical" (default): the list; "horizontal": the timeline of the Resumen, at most three events side by side. */
  orientation?: "vertical" | "horizontal";
  /** "Ver actividad completa →" under the horizontal timeline. */
  viewAllHref?: string;
};

const HORIZONTAL_MAX = 3;

/**
 * Activity feed card (frames `PersonaDetalle`, `PersonaDetalleEsencial`):
 * Visual rows with a dot, the sentence and the mono time; Esencial rows with
 * the sentence over the time. The Analítico frame has no activity card, so
 * Analítico renders nothing.
 */
export function ActivityFeedWidget({ title, emptyTitle, items, orientation = "vertical", viewAllHref }: ActivityFeedWidgetProps) {
  const emptyState = { title: emptyTitle };
  if (orientation === "horizontal") {
    return (
      <WidgetCard title={title} emptyState={emptyState}>
        {items.length > 0 ? (
          <div className="flex flex-col gap-3">
            <ol data-testid="recent-activity" data-orientation="horizontal" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {items.slice(0, HORIZONTAL_MAX).map((item) => (
                <li key={item.id} className="relative flex min-w-0 flex-col gap-1.5 border-t-2 border-border pt-3 text-[13px]">
                  <span aria-hidden="true" className="absolute -top-[5px] left-0 size-2 rounded-full bg-muted-foreground/60" />
                  <time dateTime={item.at} className="font-mono text-[11.5px] text-muted-foreground">
                    {item.when}
                  </time>
                  <Link prefetch={false} href={item.href} className="text-foreground hover:underline">
                    {item.text}
                  </Link>
                </li>
              ))}
            </ol>
            {viewAllHref ? (
              <Link
                href={viewAllHref}
                className="self-start text-[13px] font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Ver actividad completa →
              </Link>
            ) : null}
          </div>
        ) : null}
      </WidgetCard>
    );
  }
  return (
    <StyleView
      visual={() => (
        <WidgetCard title={title} emptyState={emptyState}>
          {items.length > 0 ? (
            <ul className="flex flex-col" data-testid="recent-activity">
              {items.map((item) => (
                <li key={item.id} className="flex gap-2.5 border-t border-border py-2 text-[13px]">
                  <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground/40" />
                  <Link prefetch={false} href={item.href} className="min-w-0 flex-1 text-foreground hover:underline">
                    {item.text}
                  </Link>
                  <time dateTime={item.at} className="font-mono text-[11.5px] whitespace-nowrap text-muted-foreground">
                    {item.when}
                  </time>
                </li>
              ))}
            </ul>
          ) : null}
        </WidgetCard>
      )}
      esencial={() => (
        <WidgetCard title={title} emptyState={emptyState}>
          {items.length > 0 ? (
            <ul className="flex flex-col" data-testid="recent-activity">
              {items.map((item) => (
                <li key={item.id} className="flex min-w-0 flex-col gap-[3px] border-t border-border py-3">
                  <Link prefetch={false} href={item.href} className="text-[15px] text-foreground hover:underline">
                    {item.text}
                  </Link>
                  <time dateTime={item.at} className="text-[13px] text-muted-foreground">
                    {item.when}
                  </time>
                </li>
              ))}
            </ul>
          ) : null}
        </WidgetCard>
      )}
      analitico={() => null}
    />
  );
}
