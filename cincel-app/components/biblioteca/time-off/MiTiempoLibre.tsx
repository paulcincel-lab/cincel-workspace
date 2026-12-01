"use client";

import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/shell/PageHeader";
import { KpiWidget } from "@/components/widgets/KpiWidget";
import { IMPLEMENTED } from "@/lib/actions/vacations-actions.flags";
import { myTimeOffOptions } from "@/lib/query/options/biblioteca";

import { TimeOffRequestForm } from "./TimeOffRequestForm";
import { TimeOffRequests } from "./TimeOffRequests";
import { TimeOffYearStrip } from "./TimeOffYearStrip";
import { timeOffCards } from "./time-off-cards";

export type MiTiempoLibreProps = { staffId: string; year: number; children?: ReactNode };

/**
 * "Mi tiempo libre" (#1192): the balance cards, "Solicitar tiempo libre",
 * "Mis solicitudes" with Cancelar and the year strip, all from
 * `vacations.balance(staffId)` (seeded by the page). Library widgets and
 * patterns only, so the style switch re-renders them in place. `children`
 * render under the year strip (the team strip and the documents).
 * Returns null while the query has no data (a failed read).
 */
export function MiTiempoLibre({ staffId, year, children }: MiTiempoLibreProps) {
  const timeOff = useQuery(myTimeOffOptions(staffId)).data ?? null;
  if (!timeOff) return null;
  const canRequest = IMPLEMENTED.requestVacationAction;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Mi tiempo libre"
        description={`Saldo ${year}, solicitudes y quién está fuera este mes.`}
        breadcrumb={[{ label: "Biblioteca", href: "/biblioteca" }, { label: "Mi tiempo libre" }]}
        actions={canRequest ? <TimeOffRequestForm timeOff={timeOff} /> : null}
      />
      <section aria-label={`Saldo ${year}`}>
        <KpiWidget items={timeOffCards(timeOff)} />
      </section>
      <TimeOffRequests staffId={timeOff.staffId} requests={timeOff.requests} today={timeOff.today} />
      <TimeOffYearStrip year={timeOff.year} requests={timeOff.requests} holidays={timeOff.holidays} workDays={timeOff.workDays} />
      {children}
    </div>
  );
}
