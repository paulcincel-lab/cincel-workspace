"use client";

import type { QueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, Sparkles, X } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/shadcn/card";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/shadcn/sheet";
import { addPersonaSkillAction, removePersonaSkillAction, reorderPersonaSkillsAction } from "@/lib/actions/talentos-actions";
import { filterSuggestions, foldSkill, moveSkill } from "@/lib/personas-v2/skills";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { SKILL_LABEL_MAX, type PersonaSkill, type PersonaSkillsData } from "@/lib/types/talentos-v2";

export const HABILIDADES_TITLE = "Habilidades";
export const HABILIDADES_EMPTY = "Aún no hay habilidades en este perfil.";
export const HABILIDADES_DUPLICATE = "Esa habilidad ya está en el perfil.";

/** The Personas overview filters by habilidad, so its cached lists go stale with any change here. */
const OVERVIEW_PREFIX = ["personas", "overview"] as const;

export type HabilidadesCardProps = {
  staffId: string;
  data: PersonaSkillsData;
  /** The person or `canEditPeople` (`perfil.can.manageSkills`). */
  canEdit: boolean;
  className?: string;
};

function patchSkills(qc: QueryClient, staffId: string, change: (data: PersonaSkillsData) => PersonaSkillsData) {
  qc.setQueryData<PersonaSkillsData>(qk.personas.skills(staffId), (data) => (data ? change(data) : data));
}

/**
 * Habilidades card of the profile (#1283, D17): free labels as chips, edited
 * in a sheet by the person and `canEditPeople` (add, remove, reorder) with
 * suggestions from the labels already used in the team.
 */
export function HabilidadesCard({ staffId, data, canEdit, className }: HabilidadesCardProps) {
  const [open, setOpen] = useState(false);

  return (
    <Card data-slot="habilidades-card" className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          {HABILIDADES_TITLE}
        </CardTitle>
        {canEdit ? (
          <CardAction>
            <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
              Editar
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {data.skills.length === 0 ? (
          <p className="text-sm text-muted-foreground">{HABILIDADES_EMPTY}</p>
        ) : (
          <ul aria-label={HABILIDADES_TITLE} className="flex flex-wrap gap-2">
            {data.skills.map((skill) => (
              <li key={skill.id}>
                <Badge variant="secondary">{skill.label}</Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {canEdit ? <HabilidadesSheet staffId={staffId} open={open} onOpenChange={setOpen} data={data} /> : null}
    </Card>
  );
}

type SheetProps = { staffId: string; open: boolean; onOpenChange: (open: boolean) => void; data: PersonaSkillsData };

function HabilidadesSheet({ staffId, open, onOpenChange, data }: SheetProps) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);

  const add = useActionMutation(addPersonaSkillAction, {
    setData: (qc, skill: PersonaSkill) =>
      patchSkills(qc, staffId, (d) => ({
        skills: [...d.skills, skill],
        suggestions: d.suggestions.filter((s) => foldSkill(s) !== foldSkill(skill.label)),
      })),
    onFormError: (text) => setError(text),
    invalidate: [qk.personas.skills(staffId), [...OVERVIEW_PREFIX]],
  });
  const remove = useActionMutation(removePersonaSkillAction, {
    setData: (qc, _data, vars) => patchSkills(qc, staffId, (d) => ({ ...d, skills: d.skills.filter((s) => s.id !== vars.skillId) })),
    invalidate: [qk.personas.skills(staffId), [...OVERVIEW_PREFIX]],
  });
  const reorder = useActionMutation(reorderPersonaSkillsAction, {
    setData: (qc, _data, vars) =>
      patchSkills(qc, staffId, (d) => {
        const byId = new Map(d.skills.map((s) => [s.id, s]));
        return { ...d, skills: vars.skillIds.flatMap((id, i) => (byId.has(id) ? [{ ...byId.get(id)!, sortOrder: i }] : [])) };
      }),
    invalidate: [qk.personas.skills(staffId), [...OVERVIEW_PREFIX]],
  });

  const submit = (label: string) => {
    const clean = label.trim();
    if (!clean) return;
    if (data.skills.some((s) => foldSkill(s.label) === foldSkill(clean))) {
      setError(HABILIDADES_DUPLICATE);
      return;
    }
    setError(null);
    add.mutate({ staffId, label: clean }, { onSuccess: () => setTyped("") });
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit(typed);
  };
  const move = (id: string, delta: -1 | 1) => {
    const ids = data.skills.map((s) => s.id);
    const next = moveSkill(ids, id, delta);
    if (next.join() !== ids.join()) reorder.mutate({ staffId, skillIds: next });
  };

  const suggestions = filterSuggestions(data.suggestions, typed).slice(0, 12);
  const ids = data.skills.map((s) => s.id);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Editar habilidades</SheetTitle>
          <SheetDescription>Agrega, quita o reordena las habilidades del perfil.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-5 px-4 pb-4">
          <form onSubmit={onSubmit} className="flex flex-col gap-2">
            <Label htmlFor="habilidad-nueva">Nueva habilidad</Label>
            <div className="flex gap-2">
              <Input
                id="habilidad-nueva"
                value={typed}
                maxLength={SKILL_LABEL_MAX}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "habilidad-error" : undefined}
                onChange={(e) => {
                  setTyped(e.target.value);
                  setError(null);
                }}
              />
              <Button type="submit" disabled={add.isPending || typed.trim() === ""}>
                <Plus aria-hidden="true" />
                Agregar
              </Button>
            </div>
            {error ? (
              <p id="habilidad-error" role="alert" className="text-sm text-destructive-ink">
                {error}
              </p>
            ) : null}
          </form>

          {suggestions.length > 0 ? (
            <section aria-labelledby="habilidad-sugerencias" className="flex flex-col gap-2">
              <h3 id="habilidad-sugerencias" className="text-sm font-medium">
                Sugerencias del equipo
              </h3>
              <ul className="flex flex-wrap gap-2">
                {suggestions.map((label) => (
                  <li key={label}>
                    <Button variant="outline" size="xs" disabled={add.isPending} onClick={() => submit(label)}>
                      <Plus aria-hidden="true" />
                      {label}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="habilidad-actuales" className="flex flex-col gap-2">
            <h3 id="habilidad-actuales" className="text-sm font-medium">
              En el perfil
            </h3>
            {data.skills.length === 0 ? (
              <p className="text-sm text-muted-foreground">{HABILIDADES_EMPTY}</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {data.skills.map((skill, index) => (
                  <li key={skill.id} className="flex items-center gap-1 rounded-lg border px-3 py-1.5">
                    <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{skill.label}</span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Subir ${skill.label}`}
                      disabled={index === 0 || reorder.isPending}
                      onClick={() => move(skill.id, -1)}
                    >
                      <ArrowUp aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Bajar ${skill.label}`}
                      disabled={index === ids.length - 1 || reorder.isPending}
                      onClick={() => move(skill.id, 1)}
                    >
                      <ArrowDown aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Quitar ${skill.label}`}
                      disabled={remove.isPending}
                      onClick={() => remove.mutate({ staffId, skillId: skill.id })}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
