"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/shadcn/card";
import { formatFichaDate } from "@/lib/clientes-v2/ficha-format";
import { historyEventText, visibleHistoryEvents } from "@/lib/history/format";
import { contactHistoryOptions } from "@/lib/query/options/contacts";

/**
 * "Cambios" (#1275): the client's Bitácora, moved from the old drawer to the
 * bottom of the Notas tab. Newest first, dates in the app format
 * ("12 dic 2026"). Reads `qk.contacts.history(id)`, which the page prefetches.
 */
export function ClienteCambios({ clientId }: { clientId: string }) {
  const { data } = useSuspenseQuery(contactHistoryOptions(clientId));
  const events = visibleHistoryEvents(data).sort((a, b) => b.eventAt.localeCompare(a.eventAt));
  return (
    <Card data-slot="cliente-cambios">
      <CardHeader>
        <CardTitle>
          <h2>Cambios</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay cambios registrados.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {events.map((event) => (
              <li key={event.id} className="flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0">
                <p className="text-sm">{historyEventText(event)}</p>
                <p className="text-xs text-muted-foreground">
                  {event.actor?.name ?? "Sistema"} ·{" "}
                  <time dateTime={event.eventAt}>{formatFichaDate(event.eventAt)}</time>
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
