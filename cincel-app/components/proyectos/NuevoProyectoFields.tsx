"use client";

import Link from "next/link";
import { Building2, Home, Store, Briefcase } from "lucide-react";
import type { ReactNode } from "react";

import { ChipRadio } from "@/components/patterns/ChipRadio";
import { Dropzone } from "@/components/patterns/Dropzone";
import { OptionCard } from "@/components/patterns/OptionCard";
import { Button } from "@/components/ui/shadcn/button";
import { FormField } from "@/components/ui/shadcn/form-field";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { RadioGroup } from "@/components/ui/shadcn/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { MemberChip } from "@/components/widgets/MemberChip";
import { PhaseChecklist } from "@/components/tareas/PhaseChecklist";
import { draftFlow, startForEtapa, startForFlow, type NuevoProyectoErrors } from "@/lib/proyectos-v2/nuevo-proyecto";
import type { ProjectCreateStartOptions } from "@/lib/types/core";
import {
  PROJECT_DESCRIPTION_MAX,
  PROJECT_KINDS,
  PROJECT_KIND_LABEL,
  PROJECT_SCOPES,
  PROJECT_SCOPE_LABEL,
  type NewProjectDraft,
  type ProjectKind,
  type ProjectScope,
} from "@/lib/types/proyectos-v2";

/** A person the pickers offer; `load` is the open tasks they have in the starting etapa, when known. */
export type StaffOption = { id: string; name: string; load?: number };

export const NO_VALUE = "__none__";
const KIND_ICON = { residencial: Home, comercial: Store, oficinas: Building2, otro: Briefcase } as const;

/** `aria-describedby` and `aria-invalid` of a field with an error. */
export function errorProps(id: string, message: string | undefined) {
  return message ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {};
}

export function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={`${id}-error`} className="mt-1 text-xs text-destructive">
      {message}
    </p>
  );
}

function FieldLabel({ htmlFor, required, children }: { htmlFor?: string; required?: boolean; children: ReactNode }) {
  return (
    <Label htmlFor={htmlFor} className="block text-sm font-normal text-muted-foreground">
      {children}
      {required ? <span aria-hidden="true"> *</span> : null}
    </Label>
  );
}

export type FieldsCommon = {
  draft: NewProjectDraft;
  errors: NuevoProyectoErrors;
  patch: (patch: Partial<NewProjectDraft>) => void;
};

/** "Información general": the card of step 1 (the slide). */
export function InfoFields({
  draft,
  errors,
  patch,
  clients,
  staff,
  showAdminFields,
  surfaceText,
  setSurfaceText,
}: FieldsCommon & {
  clients: Array<{ id: string; name: string }>;
  staff: StaffOption[];
  /** Admin data: "Crear cliente" and "Quién trajo el proyecto". */
  showAdminFields: boolean;
  surfaceText: string;
  setSurfaceText: (text: string) => void;
}) {
  const creatingClient = showAdminFields && draft.newClientName !== null && draft.newClientName !== undefined;
  const clientItems = Object.fromEntries(clients.map((c) => [c.id, c.name]));
  const staffItems = Object.fromEntries(staff.map((s) => [s.id, s.name]));
  const scopeItems = Object.fromEntries(PROJECT_SCOPES.map((s) => [s, PROJECT_SCOPE_LABEL[s]]));
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField className="sm:col-span-2">
        <FieldLabel htmlFor="np-name" required>Nombre del proyecto</FieldLabel>
        <Input
          id="np-name"
          value={draft.name}
          maxLength={120}
          onChange={(e) => patch({ name: e.target.value })}
          className="mt-1"
          {...errorProps("np-name", errors.name)}
        />
        <FieldError id="np-name" message={errors.name} />
      </FormField>

      <FormField className="sm:col-span-2">
        <div className="flex items-center justify-between gap-2">
          <FieldLabel htmlFor={creatingClient ? "np-new-client" : "np-client"} required>
            {creatingClient ? "Nombre del cliente nuevo" : "Cliente"}
          </FieldLabel>
          {showAdminFields ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => patch(creatingClient ? { newClientName: null } : { newClientName: "", clientId: null })}
            >
              {creatingClient ? "Elegir un cliente existente" : "Crear cliente"}
            </Button>
          ) : (
            <Link href="/personas/clientes" className="text-xs text-primary underline-offset-4 hover:underline">
              Crear cliente
            </Link>
          )}
        </div>
        {creatingClient ? (
          <Input
            id="np-new-client"
            aria-label="Nombre del cliente nuevo"
            value={draft.newClientName ?? ""}
            maxLength={160}
            onChange={(e) => patch({ newClientName: e.target.value })}
            className="mt-1"
            {...errorProps("np-client", errors.clientId)}
          />
        ) : (
          <Select
            items={clientItems}
            value={draft.clientId ?? undefined}
            onValueChange={(v) => patch({ clientId: (v as string | null) ?? null })}
          >
            <SelectTrigger id="np-client" aria-label="Cliente" className="mt-1 w-full" {...errorProps("np-client", errors.clientId)}>
              <SelectValue placeholder="Elige un cliente" />
            </SelectTrigger>
            <SelectContent>
              {clients.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <FieldError id="np-client" message={errors.clientId} />
      </FormField>

      <fieldset className="sm:col-span-2">
        <legend className="text-sm font-normal text-muted-foreground">
          Tipo de proyecto<span aria-hidden="true"> *</span>
        </legend>
        <RadioGroup
          aria-label="Tipo de proyecto"
          value={draft.projectKind ?? ""}
          onValueChange={(v) => patch({ projectKind: v as ProjectKind })}
          className="mt-1 grid-cols-2 sm:grid-cols-4"
        >
          {PROJECT_KINDS.map((k) => (
            <OptionCard key={k} value={k} label={PROJECT_KIND_LABEL[k]} icon={KIND_ICON[k]} />
          ))}
        </RadioGroup>
        <FieldError id="np-kind" message={errors.projectKind} />
        {draft.projectKind === "otro" ? (
          <FormField className="mt-2">
            <FieldLabel htmlFor="np-type" required>
              ¿Qué tipo de proyecto es?
            </FieldLabel>
            <Input
              id="np-type"
              value={draft.projectType}
              maxLength={120}
              onChange={(e) => patch({ projectType: e.target.value })}
              className="mt-1"
              {...errorProps("np-type", errors.projectType)}
            />
            <FieldError id="np-type" message={errors.projectType} />
          </FormField>
        ) : null}
      </fieldset>

      <fieldset className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
        <legend className="mb-1 text-sm font-normal text-muted-foreground">
          Ubicación<span aria-hidden="true"> *</span>
        </legend>
        <FormField className="sm:col-span-3">
          <FieldLabel htmlFor="np-street">Calle y número</FieldLabel>
          <Input
            id="np-street"
            value={draft.addressStreet}
            maxLength={200}
            onChange={(e) => patch({ addressStreet: e.target.value })}
            className="mt-1"
            {...errorProps("np-location", errors.location)}
          />
        </FormField>
        <FormField className="sm:col-span-2">
          <FieldLabel htmlFor="np-city">Ciudad</FieldLabel>
          <Input
            id="np-city"
            value={draft.addressCity}
            maxLength={120}
            onChange={(e) => patch({ addressCity: e.target.value })}
            className="mt-1"
            {...errorProps("np-location", errors.location)}
          />
        </FormField>
        <FormField>
          <FieldLabel htmlFor="np-state">Estado</FieldLabel>
          <Input
            id="np-state"
            value={draft.addressState}
            maxLength={120}
            onChange={(e) => patch({ addressState: e.target.value })}
            className="mt-1"
          />
        </FormField>
        <div className="sm:col-span-3">
          <FieldError id="np-location" message={errors.location} />
        </div>
      </fieldset>

      <FormField>
        <FieldLabel htmlFor="np-surface">Superficie aprox.</FieldLabel>
        <div className="relative mt-1">
          <Input
            id="np-surface"
            inputMode="decimal"
            value={surfaceText}
            onChange={(e) => setSurfaceText(e.target.value)}
            className="pr-10"
            {...errorProps("np-surface", errors.surfaceM2)}
          />
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
            m²
          </span>
        </div>
        <FieldError id="np-surface" message={errors.surfaceM2} />
      </FormField>

      <FormField>
        <FieldLabel htmlFor="np-scope" required>
          Alcance
        </FieldLabel>
        <Select
          items={scopeItems}
          value={draft.scope ?? undefined}
          onValueChange={(v) => patch({ scope: (v as ProjectScope | null) ?? null })}
        >
          <SelectTrigger id="np-scope" aria-label="Alcance" className="mt-1 w-full" {...errorProps("np-scope", errors.scope)}>
            <SelectValue placeholder="Elige el alcance" />
          </SelectTrigger>
          <SelectContent>
            {PROJECT_SCOPES.map((s) => (
              <SelectItem key={s} value={s}>
                {PROJECT_SCOPE_LABEL[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldError id="np-scope" message={errors.scope} />
      </FormField>

      <FormField>
        <FieldLabel htmlFor="np-start">Inicio estimado</FieldLabel>
        <Input
          id="np-start"
          type="date"
          value={draft.startDate ?? ""}
          onChange={(e) => patch({ startDate: e.target.value || null })}
          className="mt-1"
        />
      </FormField>

      <FormField>
        <FieldLabel htmlFor="np-end">Entrega estimada</FieldLabel>
        <Input
          id="np-end"
          type="date"
          value={draft.endDate ?? ""}
          onChange={(e) => patch({ endDate: e.target.value || null })}
          className="mt-1"
          {...errorProps("np-end", errors.endDate)}
        />
        <FieldError id="np-end" message={errors.endDate} />
      </FormField>

      {showAdminFields ? (
        <FormField className="sm:col-span-2">
          <FieldLabel htmlFor="np-origin" required>
            Quién trajo el proyecto
          </FieldLabel>
          <Select items={staffItems} value={draft.originStaffId ?? undefined} onValueChange={(v) => patch({ originStaffId: (v as string | null) ?? null })}>
            <SelectTrigger id="np-origin" aria-label="Quién trajo el proyecto" className="mt-1 w-full" {...errorProps("np-origin", errors.originStaffId)}>
              <SelectValue placeholder="Elige a una persona" />
            </SelectTrigger>
            <SelectContent>
              {staff.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError id="np-origin" message={errors.originStaffId} />
        </FormField>
      ) : null}

      <FormField className="sm:col-span-2">
        <FieldLabel htmlFor="np-description">Descripción</FieldLabel>
        <Textarea
          id="np-description"
          value={draft.description}
          rows={4}
          onChange={(e) => patch({ description: e.target.value })}
          className="mt-1"
          {...errorProps("np-description", errors.description)}
        />
        <div className="mt-1 flex justify-between gap-2">
          <FieldError id="np-description" message={errors.description} />
          <p className="ml-auto text-xs text-muted-foreground" aria-live="polite">
            {draft.description.length} / {PROJECT_DESCRIPTION_MAX}
          </p>
        </div>
      </FormField>
    </div>
  );
}

/** Flujo select, "Etapa inicial" chips limited to the flow, and the fases of the picked etapa. */
export function StartFields({
  options,
  draft,
  errors,
  patch,
  withPhases,
}: FieldsCommon & { options: ProjectCreateStartOptions | null; withPhases: boolean }) {
  if (!options) {
    return <p className="text-sm text-muted-foreground">Tu rol no elige la etapa inicial: el proyecto empieza con la configuración predeterminada.</p>;
  }
  const flows = options.flows ?? [];
  const flow = draftFlow(options, draft);
  const flowItems = Object.fromEntries(flows.map((f) => [f.id, f.name]));
  // The etapas of the picked flow: the flow's start etapa; "Ninguno" always.
  const inFlow = flow ? (flow.workflowIds ?? (flow.defaultWorkflowId ? [flow.defaultWorkflowId] : [])) : null;
  const etapas = inFlow ? options.etapas.filter((e) => inFlow.includes(e.id) || e.id === draft.initialWorkflowId) : options.etapas;
  const etapa = options.etapas.find((e) => e.id === draft.initialWorkflowId) ?? null;
  return (
    <div className="space-y-4">
      {withPhases && flows.length > 1 ? (
        <FormField>
          <FieldLabel htmlFor="np-flow">Flujo</FieldLabel>
          <Select items={flowItems} value={flow?.id} onValueChange={(v) => v && patch(startForFlow(options, v as string))}>
            <SelectTrigger id="np-flow" aria-label="Flujo" className="mt-1 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {flows.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      ) : null}
      <fieldset>
        <legend className="text-sm font-normal text-muted-foreground">Etapa inicial</legend>
        <RadioGroup
          aria-label="Etapa inicial"
          value={draft.initialWorkflowId ?? NO_VALUE}
          onValueChange={(v) => patch(startForEtapa(options, v === NO_VALUE ? null : (v as string)))}
          className="mt-1 flex flex-wrap gap-2"
        >
          {etapas.map((e) => (
            <ChipRadio key={e.id} value={e.id} label={e.name} />
          ))}
          <ChipRadio value={NO_VALUE} label="Ninguna" />
        </RadioGroup>
        <p className="mt-1 text-xs text-muted-foreground">
          {etapa ? "Las tareas se crean sin asignar." : "El proyecto queda sin etapa; puedes iniciarla después."}
        </p>
      </fieldset>
      {withPhases && etapa && etapa.phases.length > 0 ? (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-foreground">Fases</legend>
          <PhaseChecklist
            idPrefix="np-phase-"
            checkedIds={new Set(draft.initialPhaseIds)}
            onToggle={(id, checked) =>
              patch({
                initialPhaseIds: etapa.phases.map((p) => p.id).filter((pid) => (pid === id ? checked : draft.initialPhaseIds.includes(pid))),
              })
            }
            phases={etapa.phases.map((p) => ({ id: p.id, label: `${p.name} · ${p.templateCount} tareas` }))}
          />
          <FieldError id="np-phases" message={errors.phases} />
        </fieldset>
      ) : null}
    </div>
  );
}

function loadHint(load: number | undefined): string {
  return load === undefined ? "" : ` · ${load} ${load === 1 ? "tarea abierta" : "tareas abiertas"}`;
}

type TeamPickerProps = FieldsCommon & { staff: StaffOption[] };

function staffItems(staff: StaffOption[], extra: Record<string, string> = {}) {
  return { ...extra, ...Object.fromEntries(staff.map((s) => [s.id, `${s.name}${loadHint(s.load)}`])) };
}

/** Responsable select. */
export function ManagerField({ draft, patch, staff }: TeamPickerProps) {
  return (
    <FormField>
      <FieldLabel htmlFor="np-manager">Responsable</FieldLabel>
      <Select
        items={staffItems(staff, { [NO_VALUE]: "Sin responsable" })}
        value={draft.managerId ?? NO_VALUE}
        onValueChange={(v) => patch({ managerId: !v || v === NO_VALUE ? null : (v as string) })}
      >
        <SelectTrigger id="np-manager" className="mt-1 w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_VALUE}>Sin responsable</SelectItem>
          {staff.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
              {loadHint(s.load)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FormField>
  );
}

/** Equipo de apoyo: MemberChips and the picker to add one more. */
export function SupportField({ draft, patch, staff }: TeamPickerProps) {
  const byId = new Map(staff.map((s) => [s.id, s]));
  const supportCandidates = staff.filter(
    (s) => !draft.supportIds.includes(s.id) && s.id !== draft.managerId && s.id !== draft.coordinatorId,
  );
  return (
    <div>
      <FieldLabel htmlFor="np-support">Equipo de apoyo</FieldLabel>
      <ul className="mt-1 flex flex-wrap gap-2" aria-label="Equipo de apoyo">
        {draft.supportIds.map((id) => (
          <li key={id}>
            <MemberChip
              staffId={id}
              name={byId.get(id)?.name ?? "Persona"}
              onRemove={(sid) => patch({ supportIds: draft.supportIds.filter((x) => x !== sid) })}
            />
          </li>
        ))}
      </ul>
      <Select
        items={staffItems(staff)}
        value={null}
        onValueChange={(v) => v && patch({ supportIds: [...draft.supportIds, v as string] })}
      >
        <SelectTrigger id="np-support" className="mt-2 w-full" disabled={supportCandidates.length === 0}>
          <SelectValue placeholder="Agregar a una persona" />
        </SelectTrigger>
        <SelectContent>
          {supportCandidates.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
              {loadHint(s.load)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Step 3: Responsable, Coordinador and Equipo de apoyo. */
export function TeamFields(props: TeamPickerProps) {
  const { draft, errors, patch, staff } = props;
  return (
    <div className="space-y-4">
      <ManagerField {...props} />
      <FormField>
        <FieldLabel htmlFor="np-coordinator">Coordinador</FieldLabel>
        <Select
          items={staffItems(staff, { [NO_VALUE]: "Sin coordinador" })}
          value={draft.coordinatorId ?? NO_VALUE}
          onValueChange={(v) => patch({ coordinatorId: !v || v === NO_VALUE ? null : (v as string) })}
        >
          <SelectTrigger id="np-coordinator" className="mt-1 w-full" {...errorProps("np-coordinator", errors.coordinatorId)}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_VALUE}>Sin coordinador</SelectItem>
            {staff.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
                {loadHint(s.load)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldError id="np-coordinator" message={errors.coordinatorId} />
      </FormField>
      <SupportField {...props} />
    </div>
  );
}

/** "Imagen del proyecto": the cover picker; the file is uploaded once the project exists. */
export function CoverField({ file, onFile }: { file: File | null; onFile: (file: File | null) => void }) {
  return (
    <div>
      <p className="text-sm font-normal text-muted-foreground">Imagen del proyecto</p>
      <div className="mt-1">
        <Dropzone
          accept={["image/jpeg", "image/png", "image/webp"]}
          maxBytes={10 * 1024 * 1024}
          value={file ? [file] : []}
          onFiles={(files) => onFile(files[0] ?? null)}
        />
      </div>
    </div>
  );
}
