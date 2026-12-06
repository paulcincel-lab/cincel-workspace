"use client";

import { ArrowRight, Pencil } from "lucide-react";
import { useId, useState } from "react";

import { BenefitIcon } from "@/components/talentos/BenefitIcon";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/shadcn/card";
import { Checkbox } from "@/components/ui/shadcn/checkbox";
import { Label } from "@/components/ui/shadcn/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/shadcn/sheet";
import { setPersonaBenefitsAction } from "@/lib/actions/talentos-actions";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import type { PersonaBienestarData } from "@/lib/types/talentos-v2";

/**
 * Bienestar Cincel (#1286, D15): the person's active prestaciones as icon
 * tiles. "Ver todos los programas" opens a sheet with the catalog and its
 * descriptions; for `canManagePeople` the same sheet assigns and unassigns.
 */
export type BienestarCardProps = {
  staffId: string;
  data: PersonaBienestarData;
  canEdit: boolean;
  className?: string;
};

export function BienestarCard({ staffId, data, canEdit, className }: BienestarCardProps) {
  const [open, setOpen] = useState(false);

  return (
    <Card data-slot="bienestar-card" className={className}>
      <CardHeader>
        <CardTitle>Bienestar Cincel</CardTitle>
        <CardDescription>Programas y beneficios activos</CardDescription>
        {canEdit ? (
          <CardAction>
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
              <Pencil aria-hidden="true" />
              Editar
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {data.assigned.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin programas asignados.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {data.assigned.map((benefit) => (
              <li key={benefit.id} className="flex min-w-0 flex-col items-center gap-2 rounded-lg border border-border p-3 text-center">
                <span className="flex size-10 items-center justify-center rounded-full bg-muted text-foreground">
                  <BenefitIcon name={benefit.icon} className="size-5" />
                </span>
                <span className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">{benefit.name}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <CardFooter>
        <Button type="button" variant="link" className="px-0" onClick={() => setOpen(true)}>
          Ver todos los programas
          <ArrowRight aria-hidden="true" />
        </Button>
      </CardFooter>
      {open ? <ProgramasSheet staffId={staffId} data={data} canEdit={canEdit} onClose={() => setOpen(false)} /> : null}
    </Card>
  );
}

function ProgramasSheet({
  staffId,
  data,
  canEdit,
  onClose,
}: {
  staffId: string;
  data: PersonaBienestarData;
  canEdit: boolean;
  onClose(): void;
}) {
  const baseId = useId();
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(data.assigned.map((b) => b.id)));
  const [formError, setFormError] = useState<string | null>(null);
  const save = useActionMutation(setPersonaBenefitsAction, {
    invalidate: [qk.personas.bienestar(staffId)],
    successToast: "Programas actualizados",
    onFormError: setFormError,
  });
  const assignedIds = new Set(data.assigned.map((b) => b.id));
  const dirty = selected.size !== assignedIds.size || [...selected].some((id) => !assignedIds.has(id));

  function toggle(id: string, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function submit() {
    setFormError(null);
    try {
      await save.mutateAsync({ staffId, benefitIds: [...selected] });
      onClose();
    } catch {
      // The error text is already shown through onFormError.
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>Programas de Bienestar Cincel</SheetTitle>
          <SheetDescription>
            {canEdit ? "Marca los programas que tiene esta persona." : "Todos los programas y beneficios que ofrece Cincel."}
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4">
          {data.catalog.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aún no hay programas en el catálogo.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {data.catalog.map((benefit) => {
                const inputId = `${baseId}-${benefit.id}`;
                return (
                  <li key={benefit.id} className="flex items-start gap-3 rounded-lg border border-border p-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
                      <BenefitIcon name={benefit.icon} className="size-4" />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      {canEdit ? (
                        <Label htmlFor={inputId} className="text-sm font-medium">
                          {benefit.name}
                        </Label>
                      ) : (
                        <span className="text-sm font-medium text-foreground">{benefit.name}</span>
                      )}
                      {benefit.description ? <p className="text-sm text-muted-foreground">{benefit.description}</p> : null}
                    </div>
                    {canEdit ? (
                      <Checkbox
                        id={inputId}
                        checked={selected.has(benefit.id)}
                        disabled={save.isPending}
                        onCheckedChange={(checked) => toggle(benefit.id, checked === true)}
                      />
                    ) : assignedIds.has(benefit.id) ? (
                      <Badge variant="secondary">Activo</Badge>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          {formError ? (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          ) : null}
        </div>
        <SheetFooter>
          {canEdit ? (
            <>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="button" disabled={!dirty || save.isPending} onClick={submit}>
                {save.isPending ? "Guardando…" : "Guardar"}
              </Button>
            </>
          ) : (
            <Button type="button" variant="outline" onClick={onClose}>
              Cerrar
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
