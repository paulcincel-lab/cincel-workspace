"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Briefcase, Building2, Home, Store } from "lucide-react";

import { OptionCard } from "@/components/patterns/OptionCard";
import { errorProps, FieldError } from "@/components/proyectos/NuevoProyectoFields";
import { usePotencialMutations } from "@/components/clientes/use-potencial-mutations";
import { Alert, AlertDescription } from "@/components/ui/shadcn/alert";
import { Button } from "@/components/ui/shadcn/button";
import { Checkbox } from "@/components/ui/shadcn/checkbox";
import { FormField } from "@/components/ui/shadcn/form-field";
import { Input } from "@/components/ui/shadcn/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/shadcn/input-group";
import { Label } from "@/components/ui/shadcn/label";
import { RadioGroup } from "@/components/ui/shadcn/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/shadcn/sheet";
import {
  normalizePotencialDraft,
  POTENCIALES_COPY,
  validatePotencialDraft,
  type PotencialErrors,
} from "@/lib/clientes-v2/potenciales";
import { EMPTY_POTENCIAL_DRAFT, useClientesUi } from "@/lib/stores/clientes-ui";
import type { PotencialDraft } from "@/lib/types/clientes-v2";
import {
  PROJECT_KINDS,
  PROJECT_KIND_LABEL,
  PROSPECT_STAGES,
  PROSPECT_STAGE_LABEL,
  type ProjectKind,
  type ProspectStage,
} from "@/lib/types/proyectos-v2";

/**
 * The right-side "Registro rápido" sheet (#1271, slide 16): creates a prospect
 * project and its contact, or edits one (`editingId`). Nombre, Tipo de
 * proyecto (`OptionCard` radios) and Estado are required; each field shows its
 * own error and Enter submits. "Guardar y crear otro" keeps the sheet open
 * with an empty form. Opened from the store (`openQuickAdd`), whose draft
 * survives closing the sheet until it is saved; the controlled form
 * (`open` + `onOpenChange`) is the row's "Editar".
 */
export type RegistroRapidoSheetProps = {
  /** Prefills the form, e.g. when it opens from a row. */
  initial?: Partial<PotencialDraft>;
  /** The potencial being edited; without it the sheet creates. */
  editingId?: string | null;
  /** Controlled open state; without it the sheet follows `useClientesUi().quickAddOpen`. */
  open?: boolean;
  onOpenChange?(open: boolean): void;
};

const KIND_ICON = { residencial: Home, comercial: Store, oficinas: Building2, otro: Briefcase } as const;

const COPY = POTENCIALES_COPY.sheet;

export function RegistroRapidoSheet({ initial, editingId = null, open, onOpenChange }: RegistroRapidoSheetProps): ReactNode {
  const storeOpen = useClientesUi((s) => s.quickAddOpen);
  const isOpen = open ?? storeOpen;
  if (!isOpen) return null;
  const close = () => {
    if (onOpenChange) onOpenChange(false);
    else useClientesUi.getState().closeQuickAdd();
  };
  // Mounted per opening, so a row's draft starts from that row.
  return <SheetBody key={editingId ?? "nuevo"} initial={initial} editingId={editingId} onClose={close} />;
}

function SheetBody({
  initial,
  editingId,
  onClose,
}: {
  initial: Partial<PotencialDraft> | undefined;
  editingId: string | null;
  onClose(): void;
}) {
  const storeDraft = useClientesUi((s) => s.quickAddDraft);
  const createAnother = useClientesUi((s) => s.createAnother);
  const [localDraft, setLocalDraft] = useState<PotencialDraft>(() => ({ ...EMPTY_POTENCIAL_DRAFT, ...initial }));
  const local = editingId !== null || initial !== undefined;
  const draft = local ? localDraft : storeDraft;
  const [errors, setErrors] = useState<PotencialErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const mutations = usePotencialMutations({ onFormError: setFormError });

  const patch = (change: Partial<PotencialDraft>) => {
    if (local) setLocalDraft((d) => ({ ...d, ...change }));
    else useClientesUi.getState().patchQuickAddDraft(change);
    setFormError(null);
    setErrors((current) => {
      const next = { ...current };
      if ("name" in change) delete next.name;
      if ("projectKind" in change) delete next.projectKind;
      if ("phone" in change) delete next.phone;
      if ("email" in change) delete next.email;
      if ("estado" in change) delete next.estado;
      return next;
    });
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const found = validatePotencialDraft(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const clean = normalizePotencialDraft(draft);
    setSaving(true);
    try {
      if (editingId) await mutations.update.mutateAsync({ id: editingId, patch: clean });
      else await mutations.create.mutateAsync(clean);
    } catch {
      // The sheet shows the error inline (`onFormError`) and stays open.
      setSaving(false);
      return;
    }
    setSaving(false);
    if (!local) useClientesUi.getState().clearQuickAddDraft();
    if (!editingId && createAnother) {
      if (local) setLocalDraft({ ...EMPTY_POTENCIAL_DRAFT });
      setErrors({});
      nameRef.current?.focus();
      return;
    }
    onClose();
  }

  return (
    <Sheet open onOpenChange={(next) => (next ? undefined : onClose())}>
      <SheetContent
        side="right"
        finalFocus
        data-slot="registro-rapido"
        className="w-full gap-0 p-0 data-[side=right]:sm:max-w-[480px]"
      >
        <SheetHeader className="border-b pr-12">
          <SheetTitle>{editingId ? COPY.editTitle : COPY.title}</SheetTitle>
          <SheetDescription>{editingId ? COPY.editDescription : COPY.description}</SheetDescription>
        </SheetHeader>
        <form noValidate onSubmit={submit} aria-busy={saving || undefined} className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
            <FormField>
              <Label htmlFor="rr-name" className="block text-sm font-normal text-muted-foreground">
                {COPY.name}
                <span aria-hidden="true"> *</span>
              </Label>
              <Input
                id="rr-name"
                ref={nameRef}
                autoFocus
                value={draft.name}
                maxLength={160}
                onChange={(e) => patch({ name: e.target.value })}
                className="mt-1"
                {...errorProps("rr-name", errors.name)}
              />
              <FieldError id="rr-name" message={errors.name} />
            </FormField>

            <fieldset>
              <legend className="text-sm font-normal text-muted-foreground">
                {COPY.kind}
                <span aria-hidden="true"> *</span>
              </legend>
              <RadioGroup
                aria-label={COPY.kind}
                value={draft.projectKind}
                onValueChange={(v) => patch({ projectKind: v as ProjectKind })}
                className="mt-1 grid-cols-2"
              >
                {PROJECT_KINDS.map((k) => (
                  <OptionCard key={k} value={k} label={PROJECT_KIND_LABEL[k]} icon={KIND_ICON[k]} />
                ))}
              </RadioGroup>
              <FieldError id="rr-kind" message={errors.projectKind} />
            </fieldset>

            <FormField>
              <Label htmlFor="rr-contact" className="block text-sm font-normal text-muted-foreground">
                {COPY.contact}
              </Label>
              <Input
                id="rr-contact"
                value={draft.contactName ?? ""}
                maxLength={160}
                placeholder={COPY.contactHint}
                onChange={(e) => patch({ contactName: e.target.value })}
                className="mt-1"
              />
            </FormField>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField>
                <Label htmlFor="rr-phone" className="block text-sm font-normal text-muted-foreground">
                  {COPY.phone}
                </Label>
                <InputGroup className="mt-1">
                  <InputGroupAddon>
                    <span className="font-mono text-xs">+52</span>
                  </InputGroupAddon>
                  <InputGroupInput
                    id="rr-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    value={draft.phone ?? ""}
                    maxLength={20}
                    onChange={(e) => patch({ phone: e.target.value })}
                    {...errorProps("rr-phone", errors.phone)}
                  />
                </InputGroup>
                <FieldError id="rr-phone" message={errors.phone} />
              </FormField>
              <FormField>
                <Label htmlFor="rr-email" className="block text-sm font-normal text-muted-foreground">
                  {COPY.email}
                </Label>
                <Input
                  id="rr-email"
                  type="email"
                  autoComplete="email"
                  value={draft.email ?? ""}
                  maxLength={200}
                  onChange={(e) => patch({ email: e.target.value })}
                  className="mt-1"
                  {...errorProps("rr-email", errors.email)}
                />
                <FieldError id="rr-email" message={errors.email} />
              </FormField>
            </div>

            <FormField>
              <Label htmlFor="rr-estado" className="block text-sm font-normal text-muted-foreground">
                {COPY.estado}
                <span aria-hidden="true"> *</span>
              </Label>
              <Select
                items={PROSPECT_STAGE_LABEL}
                value={draft.estado}
                onValueChange={(v) => {
                  if (typeof v === "string") patch({ estado: v as ProspectStage });
                }}
              >
                <SelectTrigger id="rr-estado" className="mt-1 w-full" {...errorProps("rr-estado", errors.estado)}>
                  <SelectValue placeholder={COPY.estado} />
                </SelectTrigger>
                <SelectContent>
                  {PROSPECT_STAGES.map((stage) => (
                    <SelectItem key={stage} value={stage}>
                      {PROSPECT_STAGE_LABEL[stage]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError id="rr-estado" message={errors.estado} />
            </FormField>
          </div>

          <div data-slot="registro-rapido-footer" className="sticky bottom-0 border-t">
            {formError ? (
              <div className="px-4 pt-4">
                <Alert variant="destructive">
                  <AlertDescription>{formError}</AlertDescription>
                </Alert>
              </div>
            ) : null}
            <SheetFooter className="mt-0 flex-row flex-wrap items-center justify-end gap-3">
              {editingId ? null : (
                <label className="mr-auto flex items-center gap-2 text-sm text-foreground">
                  <Checkbox
                    checked={createAnother}
                    onCheckedChange={(checked) => useClientesUi.getState().setCreateAnother(checked === true)}
                  />
                  {COPY.another}
                </label>
              )}
              <Button type="button" variant="outline" onClick={onClose}>
                {COPY.cancel}
              </Button>
              <Button type="submit" disabled={saving}>
                {COPY.save}
              </Button>
            </SheetFooter>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
