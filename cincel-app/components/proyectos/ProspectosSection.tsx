"use client";

import { useMemo } from "react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { PromoteProspectDialog } from "@/components/proyectos/PromoteProspectDialog";
import { ProspectSheet } from "@/components/proyectos/ProspectSheet";
import { useProspectMutations } from "@/components/proyectos/use-prospect-mutations";
import { Input } from "@/components/ui/shadcn/input";
import { KpiRow } from "@/components/v2/layout/KpiRow";
import { PageStyleLayout } from "@/components/widgets/PageStyleLayout";
import { ProspectQuickAdd } from "@/components/widgets/ProspectQuickAdd";
import { ProspectosAnaliticoLayout } from "@/components/widgets/ProspectosAnaliticoLayout";
import { ProspectosEsencialLayout } from "@/components/widgets/ProspectosEsencialLayout";
import { ProspectosVisualLayout } from "@/components/widgets/ProspectosVisualLayout";
import { TrendCard } from "@/components/widgets/TrendCard";
import { CellCommitProvider } from "@/components/widgets/use-cell-commit";
import { prospectCanEdit, prospectCellEdits } from "@/components/widgets/prospect-cell-edits";
import { prospectActions, type ProspectosLayoutProps } from "@/components/widgets/prospectos-parts";
import { zonedIsoDate } from "@/lib/dates/zoned-formatters";
import {
  PROSPECTOS_KEY_PREFIX,
  PROSPECTOS_LOAD_FILTERS,
  TEMP_PROSPECT_PREFIX,
  filterProspects,
  isTempProspect,
  formatPotentialValue,
} from "@/lib/proyectos-v2/prospectos";
import { qk } from "@/lib/query/keys";
import { prospectosOptions } from "@/lib/query/options/proyectos";
import { useGeneralSettings } from "@/lib/settings/use-general-settings";
import { useProspectosUi } from "@/lib/stores/prospectos-ui-store";
import { PROSPECT_STAGES, PROSPECT_STAGE_LABEL, type ProspectKpis, type ProspectStage } from "@/lib/types/proyectos-v2";

/**
 * `/proyectos?seccion=prospectos` (#1211, plan P1 to P4): projects nobody
 * knows will close yet, very quick to register and to delete. Above the
 * Estilo layouts: the KPI tiles (Prospectos, then one per Estado, each
 * filtering the list) and the potential value trend card. Rows come from one
 * query, `qk.proyectos.prospectos(f)` prefetched by the page; the stage tile
 * and the search filter them on the client, so registering, editing and
 * deleting only patch that cache: counts and potential value update with no
 * refetch flash. Without `canManageProspects` the page never renders this.
 */

/** ISO dates of the sparkline points: the last one is today, one per week back. */
function weeklyPoints(series: number[], today: string): Array<{ on: string; value: number }> {
  const end = new Date(`${today}T00:00:00Z`);
  return series.map((value, i) => {
    const d = new Date(end);
    d.setUTCDate(d.getUTCDate() - 7 * (series.length - 1 - i));
    return { on: d.toISOString().slice(0, 10), value };
  });
}

function changePct(series: number[]): number | null {
  const first = series[0];
  const last = series[series.length - 1];
  if (series.length < 2 || !first) return null;
  return Math.round(((last - first) / first) * 100);
}

function kpiTiles(kpis: ProspectKpis, stage: ProspectStage | null, setStage: (s: ProspectStage | null) => void) {
  return [
    { id: "total", label: "Prospectos", value: kpis.count, size: "lg" as const, pressed: stage === null, onToggle: () => setStage(null) },
    ...PROSPECT_STAGES.map((s) => ({
      id: s,
      label: PROSPECT_STAGE_LABEL[s],
      value: kpis.byStage[s],
      size: "lg" as const,
      pressed: stage === s,
      onToggle: () => setStage(stage === s ? null : s),
    })),
  ];
}

export function ProspectosSection() {
  const { data } = useSuspenseQuery(prospectosOptions(PROSPECTOS_LOAD_FILTERS));
  const qc = useQueryClient();
  const { regional } = useGeneralSettings();
  const stage = useProspectosUi((s) => s.stage);
  const q = useProspectosUi((s) => s.q);
  const editingId = useProspectosUi((s) => s.editingId);
  const promotingId = useProspectosUi((s) => s.promotingId);
  const recent = useProspectosUi((s) => s.recent);
  const { setStage, setQ, edit, promote: openPromote } = useProspectosUi.getState();
  const mutations = useProspectMutations();

  const today = () => zonedIsoDate(new Date(), regional.timeZone);
  const edits = useMemo(
    () => prospectCellEdits(qc, () => zonedIsoDate(new Date(), regional.timeZone)),
    [qc, regional.timeZone],
  );
  const rows = useMemo(() => filterProspects(data.rows, stage, q), [data.rows, stage, q]);
  const editing = data.rows.find((r) => r.id === editingId) ?? null;
  const promoting = data.rows.find((r) => r.id === promotingId) ?? null;

  const layout: ProspectosLayoutProps = {
    rows,
    totalCount: data.rows.length,
    recentIds: recent,
    edits,
    canEdit: prospectCanEdit,
    quickAdd: (variant, colSpan) => (
      <ProspectQuickAdd
        variant={variant}
        colSpan={colSpan}
        onAdd={(draft) =>
          mutations.create.mutate({
            tempId: `${TEMP_PROSPECT_PREFIX}${crypto.randomUUID()}`,
            name: draft.name,
            client: draft.client,
            estimatedValueMxn: draft.estimatedValueMxn,
          })
        }
      />
    ),
    actions: (row) =>
      isTempProspect(row.id)
        ? []
        : prospectActions(row, {
            onEdit: (r) => edit(r.id),
            onPromote: (r) => openPromote(r.id),
            onDelete: (r) =>
              mutations.removeWithUndo(
                r,
                data.rows.findIndex((x) => x.id === r.id),
              ),
          }),
  };

  return (
    <div data-slot="prospectos-section" className="flex min-w-0 flex-col gap-4">
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <KpiRow tiles={kpiTiles(data.kpis, stage, setStage)} />
        <TrendCard
          label="Valor potencial"
          value={formatPotentialValue(data.kpis.potentialValueMxn)}
          unit="MXN"
          changePct={changePct(data.kpis.weeklyValueMxn)}
          points={weeklyPoints(data.kpis.weeklyValueMxn, today())}
          rangeLabel="últimas 4 semanas"
        />
      </div>
      <Input
        type="search"
        aria-label="Buscar prospecto"
        placeholder="Buscar por proyecto, cliente o responsable"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="max-w-md"
      />
      <CellCommitProvider queryKeys={[[...PROSPECTOS_KEY_PREFIX], qk.proyectos.counts()]}>
        <PageStyleLayout
          visual={() => <ProspectosVisualLayout {...layout} />}
          esencial={() => <ProspectosEsencialLayout {...layout} />}
          analitico={() => <ProspectosAnaliticoLayout {...layout} />}
        />
      </CellCommitProvider>
      <ProspectSheet
        row={editing}
        onOpenChange={(open) => {
          if (!open) edit(null);
        }}
        onSave={async (row, patch, display) => {
          await mutations.update.mutateAsync({ id: row.id, patch, display });
        }}
      />
      <PromoteProspectDialog
        row={promoting}
        onOpenChange={(open) => {
          if (!open) openPromote(null);
        }}
        onConfirm={async (row, choice) => {
          await mutations.promote.mutateAsync({ id: row.id, ...choice });
        }}
      />
    </div>
  );
}
