"use client";

import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";

import { FormDialog } from "@/components/patterns/FormDialog";
import { FormField } from "@/components/ui/shadcn/form-field";
import { Label } from "@/components/ui/shadcn/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { projectCreateStartOptions } from "@/lib/query/options/proyectos";
import type { ProspectRow } from "@/lib/types/proyectos-v2";

/**
 * "Pasar a En proceso" (#1211): a small dialog with the flujo (shown when
 * there is more than one) and the etapa inicial. The options are the create
 * dialog's (`qk.proyectos.createStart()`), read only while this dialog is
 * open. The default etapa follows the flow's auto-start. Confirming moves
 * the row to En proceso at once; the caller runs the promotion.
 */
export type PromoteProspectDialogProps = {
  row: ProspectRow | null;
  onOpenChange(open: boolean): void;
  onConfirm(row: ProspectRow, choice: { flowId?: string; startWorkflowId?: string | null }): Promise<void>;
};

/** The etapa select's sentinels: follow the flow's default, or start no etapa. */
const DEFAULT_START = "default";
const NO_START = "none";

export function PromoteProspectDialog({ row, onOpenChange, onConfirm }: PromoteProspectDialogProps): ReactNode {
  return row ? <DialogBody key={row.id} row={row} onOpenChange={onOpenChange} onConfirm={onConfirm} /> : null;
}

function DialogBody({ row, onOpenChange, onConfirm }: { row: ProspectRow } & Pick<PromoteProspectDialogProps, "onOpenChange" | "onConfirm">) {
  const options = useQuery(projectCreateStartOptions());
  const flows = options.data?.flows ?? [];
  const etapas = options.data?.etapas ?? [];
  const defaultFlow = flows.find((f) => f.isDefault) ?? flows[0] ?? null;
  const [flowChoice, setFlowChoice] = useState<string | null>(null);
  const [startChoice, setStartChoice] = useState<string>(DEFAULT_START);
  const flowId = flowChoice ?? defaultFlow?.id ?? null;

  const flowItems: Record<string, string> = {};
  for (const f of flows) flowItems[f.id] = f.name;
  const startItems: Record<string, string> = { [DEFAULT_START]: "Según el flujo", [NO_START]: "Ninguna" };
  for (const e of etapas) startItems[e.id] = e.name;

  async function submit() {
    const choice: { flowId?: string; startWorkflowId?: string | null } = {};
    if (flowChoice && flowChoice !== defaultFlow?.id) choice.flowId = flowChoice;
    if (startChoice === NO_START) choice.startWorkflowId = null;
    else if (startChoice !== DEFAULT_START) choice.startWorkflowId = startChoice;
    await onConfirm(row, choice);
    onOpenChange(false);
  }

  return (
    <FormDialog
      title="Pasar a En proceso"
      description={`«${row.name}» se vuelve un proyecto: se crean sus carpetas y arranca la etapa inicial. Conserva su historial.`}
      open
      onOpenChange={onOpenChange}
      onSubmit={submit}
      submitLabel="Pasar a En proceso"
    >
      <div className="flex flex-col gap-4">
        {flows.length > 1 ? (
          <FormField className="flex flex-col gap-1.5">
            <Label>Flujo</Label>
            <Select
              items={flowItems}
              value={flowId}
              onValueChange={(v) => {
                if (typeof v === "string") setFlowChoice(v);
              }}
            >
              <SelectTrigger>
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
        <FormField className="flex flex-col gap-1.5">
          <Label>Etapa inicial</Label>
          <Select
            items={startItems}
            value={startChoice}
            onValueChange={(v) => {
              if (typeof v === "string") setStartChoice(v);
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={DEFAULT_START}>Según el flujo</SelectItem>
              <SelectItem value={NO_START}>Ninguna</SelectItem>
              {etapas.map((e) => (
                <SelectItem key={e.id} value={e.id}>
                  {e.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      </div>
    </FormDialog>
  );
}
