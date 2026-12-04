import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/shadcn/card";

/**
 * A card head plus a `<dl>` of icon, term and value rows, for Información
 * general and Cliente (a company block above the contact rows).
 */
export type InfoCardRow = { icon?: LucideIcon; term: string; value: ReactNode };

export type InfoCardProps = {
  title: string;
  /** Icon before the title. */
  icon?: LucideIcon;
  rows: InfoCardRow[];
  /** A block above the rows (the company block of the Cliente card). */
  header?: ReactNode;
  /** An action in the card head, e.g. "Editar". */
  action?: ReactNode;
  className?: string;
};

export function InfoCard({ title, icon: TitleIcon, rows, header, action, className }: InfoCardProps) {
  return (
    <Card data-slot="info-card" className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {TitleIcon ? <TitleIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /> : null}
          {title}
        </CardTitle>
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {header}
        {rows.length > 0 ? (
          <dl className="flex flex-col gap-3">
            {rows.map((row) => {
              const Icon = row.icon;
              return (
                <div key={row.term} className="flex min-w-0 items-start gap-3 text-sm">
                  {Icon ? <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" /> : null}
                  <dt className="w-32 shrink-0 text-muted-foreground">{row.term}</dt>
                  <dd className="min-w-0 flex-1 text-foreground [overflow-wrap:anywhere]">{row.value}</dd>
                </div>
              );
            })}
          </dl>
        ) : null}
      </CardContent>
    </Card>
  );
}
