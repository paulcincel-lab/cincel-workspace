"use client";

import { Button } from "@/components/ui/shadcn/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/shadcn/card";
import { formatFichaDate, formatSurface } from "@/lib/proyectos/ficha-format";
import { draftFlow, draftStartEtapa, NUEVO_PROYECTO_STEP_LABEL } from "@/lib/proyectos-v2/nuevo-proyecto";
import type { NuevoProyectoStep } from "@/lib/stores/nuevo-proyecto-store";
import type { ProjectCreateStartOptions } from "@/lib/types/core";
import {
  PROJECT_KIND_LABEL,
  PROJECT_SCOPE_LABEL,
  type NewProjectDraft,
} from "@/lib/types/proyectos-v2";

type Named = { id: string; name: string };

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2 py-1 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{value || "Sin definir"}</dd>
    </div>
  );
}

function Section({
  step,
  onEdit,
  children,
}: {
  step: NuevoProyectoStep;
  onEdit: (step: NuevoProyectoStep) => void;
  children: React.ReactNode;
}) {
  const label = NUEVO_PROYECTO_STEP_LABEL[step];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{label}</CardTitle>
        <CardAction>
          <Button type="button" variant="outline" size="sm" onClick={() => onEdit(step)} aria-label={`Editar ${label}`}>
            Editar
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <dl>{children}</dl>
      </CardContent>
    </Card>
  );
}

/** Step 4: the whole draft in read-only rows, each section with an "Editar" button back to its step. */
export function NuevoProyectoSummary({
  draft,
  clients,
  staff,
  startOptions,
  hasCover,
  onEdit,
}: {
  draft: NewProjectDraft;
  clients: Named[];
  staff: Named[];
  startOptions: ProjectCreateStartOptions | null;
  hasCover: boolean;
  onEdit: (step: NuevoProyectoStep) => void;
}) {
  const nameOf = (list: Named[], id: string | null) => list.find((x) => x.id === id)?.name ?? "";
  const etapa = draftStartEtapa(startOptions, draft);
  const flow = draftFlow(startOptions, draft);
  const phases = etapa ? etapa.phases.filter((p) => draft.initialPhaseIds.includes(p.id)).map((p) => p.name) : [];
  const location = [draft.addressStreet, draft.addressCity, draft.addressState].map((p) => p.trim()).filter(Boolean).join(", ");
  const kind = draft.projectKind === "otro" ? draft.projectType : draft.projectKind ? PROJECT_KIND_LABEL[draft.projectKind] : "";
  return (
    <div className="space-y-4">
      <Section step="info" onEdit={onEdit}>
        <Row label="Nombre" value={draft.name} />
        <Row label="Cliente" value={draft.clientId ? nameOf(clients, draft.clientId) : draft.newClientName ? `${draft.newClientName} (nuevo)` : ""} />
        <Row label="Tipo de proyecto" value={kind} />
        <Row label="Ubicación" value={location} />
        <Row label="Superficie" value={draft.surfaceM2 === null ? "" : formatSurface(draft.surfaceM2)} />
        <Row label="Alcance" value={draft.scope ? PROJECT_SCOPE_LABEL[draft.scope] : ""} />
        <Row label="Inicio estimado" value={draft.startDate ? formatFichaDate(draft.startDate) : ""} />
        <Row label="Entrega estimada" value={draft.endDate ? formatFichaDate(draft.endDate) : ""} />
        <Row label="Quién trajo el proyecto" value={nameOf(staff, draft.originStaffId ?? null)} />
        <Row label="Imagen" value={hasCover ? "Se sube al crear el proyecto" : ""} />
        <Row label="Descripción" value={draft.description} />
      </Section>
      <Section step="alcance" onEdit={onEdit}>
        {startOptions ? (
          <>
            <Row label="Flujo" value={flow?.name ?? ""} />
            <Row label="Etapa inicial" value={etapa?.name ?? "Ninguna"} />
            <Row label="Fases" value={phases.join(", ")} />
          </>
        ) : (
          <Row label="Etapa inicial" value="Configuración predeterminada" />
        )}
      </Section>
      <Section step="equipo" onEdit={onEdit}>
        <Row label="Responsable" value={nameOf(staff, draft.managerId)} />
        <Row label="Coordinador" value={nameOf(staff, draft.coordinatorId)} />
        <Row label="Equipo de apoyo" value={draft.supportIds.map((id) => nameOf(staff, id)).filter(Boolean).join(", ")} />
      </Section>
    </div>
  );
}
