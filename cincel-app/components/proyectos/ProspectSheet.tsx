"use client";

import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";

import { FormSheet } from "@/components/patterns/FormSheet";
import { FormField } from "@/components/ui/shadcn/form-field";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { catalogOptions } from "@/lib/query/options/catalog";
import { formatProspectValue, parseValueInput, type ProspectPatch } from "@/lib/proyectos-v2/prospectos";
import {
  NEXT_STEP_NOTE_MAX,
  PROJECT_KINDS,
  PROJECT_KIND_LABEL,
  PROJECT_SCOPES,
  PROJECT_SCOPE_LABEL,
  PROSPECT_STAGES,
  PROSPECT_STAGE_LABEL,
  type ProjectKind,
  type ProjectScope,
  type ProspectRow,
  type ProspectStage,
} from "@/lib/types/proyectos-v2";

/**
 * "Editar" on a prospect (#1211): the `FormSheet` with every field. It saves
 * only what changed; the caller's `onSave` is optimistic and rejects with the
 * action error, which the sheet shows inline.
 */
export type ProspectSheetProps = {
  row: ProspectRow | null;
  onOpenChange(open: boolean): void;
  onSave(row: ProspectRow, patch: ProspectPatch, display: Partial<ProspectRow>): Promise<void>;
};

const NONE = "none";

type Draft = {
  name: string;
  stage: ProspectStage;
  clientId: string;
  value: string;
  managerId: string;
  kind: string;
  scope: string;
  nextStepOn: string;
  nextStepNote: string;
};

function draftOf(row: ProspectRow): Draft {
  return {
    name: row.name,
    stage: row.stage,
    clientId: row.clientId ?? NONE,
    value: row.estimatedValueMxn === null ? "" : String(row.estimatedValueMxn),
    managerId: row.managerId ?? NONE,
    kind: row.projectKind ?? NONE,
    scope: row.scope ?? NONE,
    nextStepOn: row.nextStepOn ?? "",
    nextStepNote: row.nextStepNote ?? "",
  };
}

export function ProspectSheet({ row, onOpenChange, onSave }: ProspectSheetProps): ReactNode {
  // Remounted per prospect, so the draft starts from that row.
  return row ? <SheetBody key={row.id} row={row} onOpenChange={onOpenChange} onSave={onSave} /> : null;
}

function SheetBody({ row, onOpenChange, onSave }: { row: ProspectRow } & Pick<ProspectSheetProps, "onOpenChange" | "onSave">) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(row));
  const [error, setError] = useState<string | null>(null);
  const clients = useQuery(catalogOptions.contacts("cliente"));
  const staff = useQuery(catalogOptions.staff());
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setError(null);
  };

  const clientItems: Record<string, string> = { [NONE]: "Sin cliente" };
  for (const c of clients.data ?? []) clientItems[c.id] = c.name;
  if (row.clientId && !clientItems[row.clientId]) clientItems[row.clientId] = row.clientName ?? "Cliente";
  const staffItems: Record<string, string> = { [NONE]: "Sin responsable" };
  for (const s of staff.data ?? []) staffItems[s.id] = s.name;
  if (row.managerId && !staffItems[row.managerId]) staffItems[row.managerId] = row.managerName ?? "Responsable";
  const kindItems: Record<string, string> = { [NONE]: "Sin tipo", ...PROJECT_KIND_LABEL };
  const scopeItems: Record<string, string> = { [NONE]: "Sin alcance", ...PROJECT_SCOPE_LABEL };

  async function submit() {
    const name = draft.name.trim();
    if (!name) {
      setError("El nombre no puede quedar vacío.");
      return;
    }
    const value = parseValueInput(draft.value);
    if (value === undefined) {
      setError("El valor estimado debe ser un número, por ejemplo 1200000.");
      return;
    }
    const before = draftOf(row);
    const patch: ProspectPatch = {};
    const display: Partial<ProspectRow> = {};
    if (name !== row.name) patch.name = name;
    if (draft.stage !== before.stage) patch.stage = draft.stage;
    if (draft.clientId !== before.clientId) {
      patch.clientId = draft.clientId === NONE ? null : draft.clientId;
      display.clientName = draft.clientId === NONE ? null : (clientItems[draft.clientId] ?? null);
    }
    if (value !== row.estimatedValueMxn) patch.estimatedValueMxn = value;
    if (draft.managerId !== before.managerId) {
      patch.managerId = draft.managerId === NONE ? null : draft.managerId;
      display.managerName = draft.managerId === NONE ? null : (staffItems[draft.managerId] ?? null);
    }
    if (draft.kind !== before.kind) patch.projectKind = draft.kind === NONE ? null : (draft.kind as ProjectKind);
    if (draft.scope !== before.scope) patch.scope = draft.scope === NONE ? null : (draft.scope as ProjectScope);
    if (draft.nextStepOn !== before.nextStepOn) patch.nextStepOn = draft.nextStepOn || null;
    if (draft.nextStepNote !== before.nextStepNote) patch.nextStepNote = draft.nextStepNote.trim() || null;
    if (Object.keys(patch).length === 0) {
      onOpenChange(false);
      return;
    }
    await onSave(row, patch, display);
    onOpenChange(false);
  }

  return (
    <FormSheet
      title={`Editar «${row.name}»`}
      description={`Valor estimado actual: ${formatProspectValue(row.estimatedValueMxn)}`}
      open
      onOpenChange={onOpenChange}
      onSubmit={submit}
      submitLabel="Guardar"
      error={error}
    >
      <div className="flex flex-col gap-4">
        <FormField className="flex flex-col gap-1.5">
          <Label>Nombre</Label>
          <Input value={draft.name} maxLength={160} onChange={(e) => set("name", e.target.value)} />
        </FormField>
        <FormField className="flex flex-col gap-1.5">
          <Label>Estado</Label>
          <PickSelect items={PROSPECT_STAGE_LABEL} value={draft.stage} onChange={(v) => set("stage", v as ProspectStage)}>
            {PROSPECT_STAGES.map((stage) => (
              <SelectItem key={stage} value={stage}>
                {PROSPECT_STAGE_LABEL[stage]}
              </SelectItem>
            ))}
          </PickSelect>
        </FormField>
        <FormField className="flex flex-col gap-1.5">
          <Label>Cliente</Label>
          <PickSelect items={clientItems} value={draft.clientId} onChange={(v) => set("clientId", v)}>
            {Object.entries(clientItems).map(([id, label]) => (
              <SelectItem key={id} value={id}>
                {label}
              </SelectItem>
            ))}
          </PickSelect>
        </FormField>
        <FormField className="flex flex-col gap-1.5">
          <Label>Valor estimado (MXN)</Label>
          <Input inputMode="decimal" className="font-mono" value={draft.value} onChange={(e) => set("value", e.target.value)} />
        </FormField>
        <FormField className="flex flex-col gap-1.5">
          <Label>Responsable</Label>
          <PickSelect items={staffItems} value={draft.managerId} onChange={(v) => set("managerId", v)}>
            {Object.entries(staffItems).map(([id, label]) => (
              <SelectItem key={id} value={id}>
                {label}
              </SelectItem>
            ))}
          </PickSelect>
        </FormField>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField className="flex flex-col gap-1.5">
            <Label>Tipo de proyecto</Label>
            <PickSelect items={kindItems} value={draft.kind} onChange={(v) => set("kind", v)}>
              <SelectItem value={NONE}>Sin tipo</SelectItem>
              {PROJECT_KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {PROJECT_KIND_LABEL[kind]}
                </SelectItem>
              ))}
            </PickSelect>
          </FormField>
          <FormField className="flex flex-col gap-1.5">
            <Label>Alcance</Label>
            <PickSelect items={scopeItems} value={draft.scope} onChange={(v) => set("scope", v)}>
              <SelectItem value={NONE}>Sin alcance</SelectItem>
              {PROJECT_SCOPES.map((scope) => (
                <SelectItem key={scope} value={scope}>
                  {PROJECT_SCOPE_LABEL[scope]}
                </SelectItem>
              ))}
            </PickSelect>
          </FormField>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[10rem_1fr]">
          <FormField className="flex flex-col gap-1.5">
            <Label>Fecha del próximo paso</Label>
            <Input type="date" value={draft.nextStepOn} onChange={(e) => set("nextStepOn", e.target.value)} />
          </FormField>
          <FormField className="flex flex-col gap-1.5">
            <Label>Próximo paso</Label>
            <Input
              value={draft.nextStepNote}
              maxLength={NEXT_STEP_NOTE_MAX}
              placeholder="Llamar para confirmar la propuesta"
              onChange={(e) => set("nextStepNote", e.target.value)}
            />
          </FormField>
        </div>
      </div>
    </FormSheet>
  );
}

function PickSelect(props: {
  items: Record<string, string>;
  value: string;
  onChange(value: string): void;
  children: ReactNode;
}) {
  return (
    <Select
      items={props.items}
      value={props.value}
      onValueChange={(v) => {
        if (typeof v === "string") props.onChange(v);
      }}
    >
      <SelectTrigger>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>{props.children}</SelectContent>
    </Select>
  );
}
