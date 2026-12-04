import Link from "next/link";
import type { LucideIcon } from "lucide-react";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/shadcn/tabs";
import { cn } from "@/lib/utils";

/**
 * Underline tabs with icons and counts, as real links with
 * `aria-current="page"` on the current one. The row scrolls sideways when it
 * does not fit (390 px). `ProjectSectionNav` is a thin caller.
 */
export type SectionTabItem = {
  id: string;
  label: string;
  href: string;
  icon?: LucideIcon;
  count?: number;
  /** Hides the tab below the `md` breakpoint (the rest move to a menu on phones). */
  hideOnMobile?: boolean;
};

export type SectionTabsProps = {
  items: SectionTabItem[];
  /** The `id` of the current item. */
  current: string | null | undefined;
  /** How the count shows: "(3)" or a pill. Omitted: the plain mono number. */
  countStyle?: "paren" | "pill";
  ariaLabel: string;
  className?: string;
};

function Count({ count, countStyle }: { count: number; countStyle: SectionTabsProps["countStyle"] }) {
  if (countStyle === "paren") {
    return (
      <span data-slot="section-tab-count" className="font-mono text-xs text-muted-foreground">
        {`(${count})`}
      </span>
    );
  }
  if (countStyle === "pill") {
    return (
      <span
        data-slot="section-tab-count"
        className="rounded-full bg-muted px-1.5 font-mono text-xs text-muted-foreground tabular-nums"
      >
        {count}
      </span>
    );
  }
  return (
    <span data-slot="section-tab-count" className="font-mono text-xs text-muted-foreground">
      {count}
    </span>
  );
}

export function SectionTabs({ items, current, countStyle, ariaLabel, className }: SectionTabsProps) {
  return (
    <nav aria-label={ariaLabel} className={cn("max-w-full overflow-x-auto overflow-y-hidden", className)}>
      <Tabs value={current ?? undefined}>
        <TabsList variant="line" className="max-w-full">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <TabsTrigger
                key={item.id}
                value={item.id}
                nativeButton={false}
                className={item.hideOnMobile ? "hidden md:inline-flex" : undefined}
                render={<Link href={item.href} aria-current={item.id === current ? "page" : undefined} />}
              >
                {Icon ? <Icon aria-hidden="true" className="size-4" /> : null}
                {item.label}
                {item.count !== undefined ? <Count count={item.count} countStyle={countStyle} /> : null}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>
    </nav>
  );
}
