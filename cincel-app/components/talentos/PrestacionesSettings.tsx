"use client";

import { Pencil, Plus } from "lucide-react";
import { useId, useState } from "react";

import { Field, AdminPageHeading } from "@/components/ajustes/AdminFields";
import { FormDialog } from "@/components/patterns/FormDialog";
import { SettingsSection } from "@/components/patterns/SettingsSection";
import { BenefitIcon } from "@/components/talentos/BenefitIcon";
import { BenefitIconPicker } from "@/components/talentos/BenefitIconPicker";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Switch } from "@/components/ui/shadcn/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { createBenefitAction, updateBenefitAction } from "@/lib/actions/talentos-actions";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import type { Benefit, BeneficiosCatalogData } from "@/lib/types/talentos-v2";

/**
 * Ajustes › Prestaciones (#1286, D15): the catalog of Bienestar Cincel with
 * name, icon, description and active. Edited in a dialog; `canManagePeople`
 * only (the page guard and every action check it).
 */
export type PrestacionesSettingsProps = {
  data: BeneficiosCatalogData;
};

export type BenefitDraftForm = { name: string; icon: string | null; description: string };

const EMPTY_DRAFT: BenefitDraftForm = { name: "", icon: null, description: "" };
/** Every person's Bienestar card reads the catalog too. */
const INVALIDATE_ALL = [qk.personas.beneficios(), ["personas", "perfil"] as const];

/** A name and nothing else is required; the same limits as `BenefitDraftSchema`. */
export function validateBenefitDraft(draft: BenefitDraftForm): { name?: string; description?: string } {
  const errors: { name?: string; description?: string } = {};
  const name = draft.name.trim();
  if (!name) errors.name = "Escribe el nombre de la prestación.";
  else if (name.length > 80) errors.name = "El nombre admite hasta 80 caracteres.";
  if (draft.description.trim().length > 300) errors.description = "La descripción admite hasta 300 caracteres.";
  return errors;
}

export function PrestacionesSettings({ data }: PrestacionesSettingsProps) {
  const [editing, setEditing] = useState<Benefit | "new" | null>(null);
  const toggle = useActionMutation(updateBenefitAction, { invalidate: INVALIDATE_ALL });

  return (
    <div className="flex flex-col gap-5">
      <AdminPageHeading
        title="Prestaciones"
        description="Los programas y beneficios de Bienestar Cincel. Se asignan a cada persona desde su perfil."
      />
      <SettingsSection
        level={3}
        title="Catálogo"
        description="Las prestaciones inactivas dejan de ofrecerse, pero se conservan."
        actions={
          <Button type="button" onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" />
            Nueva prestación
          </Button>
        }
      >
        {data.benefits.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no hay prestaciones. Agrega la primera.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Prestación</TableHead>
                <TableHead>Descripción</TableHead>
                <TableHead className="text-right">Activa</TableHead>
                <TableHead className="w-10">
                  <span className="sr-only">Acciones</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.benefits.map((benefit) => (
                <TableRow key={benefit.id}>
                  <TableCell>
                    <span className="flex items-center gap-2 font-medium">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-foreground">
                        <BenefitIcon name={benefit.icon} className="size-4" />
                      </span>
                      {benefit.name}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-normal text-muted-foreground">{benefit.description ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    <Switch
                      aria-label={`Activa: ${benefit.name}`}
                      checked={benefit.active}
                      disabled={toggle.isPending}
                      onCheckedChange={(active) => toggle.mutate({ id: benefit.id, patch: { active } })}
                    />
                  </TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Editar ${benefit.name}`}
                      onClick={() => setEditing(benefit)}
                    >
                      <Pencil aria-hidden="true" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SettingsSection>
      {editing ? (
        <BenefitFormDialog key={editing === "new" ? "new" : editing.id} benefit={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      ) : null}
    </div>
  );
}

function draftOf(benefit: Benefit | null): BenefitDraftForm {
  return benefit ? { name: benefit.name, icon: benefit.icon, description: benefit.description ?? "" } : EMPTY_DRAFT;
}

function BenefitFormDialog({ benefit, onClose }: { benefit: Benefit | null; onClose(): void }) {
  const baseId = useId();
  const [draft, setDraft] = useState<BenefitDraftForm>(() => draftOf(benefit));
  const [formError, setFormError] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ name?: string; description?: string }>({});
  const create = useActionMutation(createBenefitAction, { invalidate: INVALIDATE_ALL, onFormError: setFormError, successToast: "Prestación creada" });
  const update = useActionMutation(updateBenefitAction, { invalidate: INVALIDATE_ALL, onFormError: setFormError, successToast: "Prestación guardada" });
  const pending = create.isPending || update.isPending;

  async function submit() {
    setFormError(null);
    const found = validateBenefitDraft(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const fields = { name: draft.name.trim(), icon: draft.icon, description: draft.description.trim() || null };
    try {
      if (benefit) await update.mutateAsync({ id: benefit.id, patch: fields });
      else await create.mutateAsync(fields);
      onClose();
    } catch {
      // The error text is already in the form through onFormError.
    }
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={benefit ? "Editar prestación" : "Nueva prestación"}
      description="Se muestra en el perfil de las personas que la tienen asignada."
      submitLabel={benefit ? "Guardar" : "Crear prestación"}
      onSubmit={submit}
      pending={pending}
      error={formError}
    >
      <div className="flex flex-col gap-4">
        <Field htmlFor={`${baseId}-name`} label="Nombre" error={errors.name}>
          <Input
            id={`${baseId}-name`}
            value={draft.name}
            maxLength={80}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? `${baseId}-name-error` : undefined}
            onChange={(event) => setDraft((d) => ({ ...d, name: event.target.value }))}
          />
        </Field>
        <Field htmlFor={`${baseId}-description`} label="Descripción" error={errors.description}>
          <Textarea
            id={`${baseId}-description`}
            value={draft.description}
            rows={3}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={errors.description ? `${baseId}-description-error` : undefined}
            onChange={(event) => setDraft((d) => ({ ...d, description: event.target.value }))}
          />
        </Field>
        <Field htmlFor={`${baseId}-icon`} label="Ícono">
          <BenefitIconPicker id={`${baseId}-icon`} value={draft.icon} onChange={(icon) => setDraft((d) => ({ ...d, icon }))} />
        </Field>
      </div>
    </FormDialog>
  );
}
