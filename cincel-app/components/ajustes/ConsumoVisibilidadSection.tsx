"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { useId, useState } from "react";

import { SettingsRow } from "@/components/patterns/SettingsRow";
import { SettingsSection } from "@/components/patterns/SettingsSection";
import { Badge } from "@/components/ui/shadcn/badge";
import { Checkbox } from "@/components/ui/shadcn/checkbox";
import { Label } from "@/components/ui/shadcn/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/shadcn/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { Switch } from "@/components/ui/shadcn/switch";
import { saveUsageVisibilityPolicyAction, setUsageVisibilityOverrideAction } from "@/lib/actions/usage-visibility-actions";
import { OFFICIAL_CINCEL_ROLES } from "@/lib/data/roles";
import type {
  UsageVisibilityDetail,
  UsageVisibilityMode,
  UsageVisibilityOverride,
  UsageVisibilityPolicy,
} from "@/lib/metering/types";
import { canSeeOwnUsageForRole } from "@/lib/metering/visibility";
import type { UsageVisibilityPageData } from "@/lib/metering/visibility-settings";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { usageVisibilityOptions } from "@/lib/query/options/consumo-visibilidad";

const MODES: ReadonlyArray<{ value: UsageVisibilityMode; label: string; description: string }> = [
  { value: "nadie", label: "Nadie", description: "Solo administradores ven el consumo. Es el valor predeterminado." },
  { value: "todo_el_equipo", label: "Todo el equipo", description: "Cada persona ve su propio consumo." },
  { value: "por_rol", label: "Por rol", description: "Ven su consumo las personas de los roles que elijas." },
  { value: "por_persona", label: "Por persona", description: "Solo ven su consumo las personas marcadas como Siempre." },
];

const DETAILS: ReadonlyArray<{ value: UsageVisibilityDetail; label: string }> = [
  { value: "tokens", label: "Solo tokens" },
  { value: "tokens_y_costo", label: "Tokens y costo estimado" },
];

const OVERRIDES: ReadonlyArray<{ value: UsageVisibilityOverride; label: string }> = [
  { value: "hereda", label: "Hereda del rol" },
  { value: "siempre", label: "Siempre" },
  { value: "nunca", label: "Nunca" },
];

const OVERRIDE_ITEMS = Object.fromEntries(OVERRIDES.map((o) => [o.value, o.label]));

/**
 * Ajustes › Consumo › "Quién puede ver su propio consumo" (#1190). Every
 * control saves on change through the policy and override actions (admin
 * only, logged in the history); the data is the `qk.consumo.visibility()`
 * query, so there is no local copy to drift.
 */
export function ConsumoVisibilidadSection() {
  const { data } = useSuspenseQuery(usageVisibilityOptions());
  const baseId = useId();
  const [previewId, setPreviewId] = useState<string | null>(null);

  const savePolicy = useActionMutation(saveUsageVisibilityPolicyAction, {
    setData: (qc, next) =>
      qc.setQueryData<UsageVisibilityPageData>(qk.consumo.visibility(), (old) => (old ? { ...old, policy: next } : old)),
    invalidate: [qk.consumo.visibility()],
    successToast: "Visibilidad del consumo guardada.",
  });
  const saveOverride = useActionMutation(setUsageVisibilityOverrideAction, {
    setData: (qc, next) =>
      qc.setQueryData<UsageVisibilityPageData>(qk.consumo.visibility(), (old) =>
        old
          ? { ...old, people: old.people.map((p) => (p.id === next.staffId ? { ...p, override: next.override } : p)) }
          : old,
      ),
    invalidate: [qk.consumo.visibility()],
  });

  const { policy, people } = data;
  const update = (patch: Partial<UsageVisibilityPolicy>) => savePolicy.mutate({ ...policy, ...patch });
  const toggleRole = (role: string, on: boolean) =>
    update({ roles: on ? [...new Set([...policy.roles, role])] : policy.roles.filter((r) => r !== role) });

  const preview = people.find((p) => p.id === previewId) ?? people[0] ?? null;
  const previewAllowed = preview ? canSeeOwnUsageForRole(preview.access, policy, preview.override) : false;
  const showOverrides = policy.mode !== "nadie" || people.some((p) => p.override !== "hereda");

  return (
    <SettingsSection
      title="Quién puede ver su propio consumo"
      description="Nadie ve el consumo de otra persona, salvo administración en Consumo."
      level={3}
    >
      <SettingsRow
        label="Modo"
        control={
          <RadioGroup
            aria-label="Modo"
            value={policy.mode}
            onValueChange={(value) => update({ mode: value as UsageVisibilityMode })}
          >
            {MODES.map((mode) => (
              <div key={mode.value} className="flex items-start gap-2">
                <RadioGroupItem id={`${baseId}-${mode.value}`} value={mode.value} aria-label={mode.label} />
                <Label htmlFor={`${baseId}-${mode.value}`} className="flex flex-col items-start gap-0.5 font-normal">
                  <span className="font-medium">{mode.label}</span>
                  <span className="text-muted-foreground">{mode.description}</span>
                </Label>
              </div>
            ))}
          </RadioGroup>
        }
      />

      {policy.mode === "por_rol" ? (
        <SettingsRow
          label="Roles"
          description="Administrador siempre está activo."
          control={
            <div role="group" aria-label="Roles" className="flex flex-col gap-2">
              {OFFICIAL_CINCEL_ROLES.map((role) => {
                const id = `${baseId}-rol-${role}`;
                const isAdmin = role === "Administrador";
                return (
                  <div key={role} className="flex items-center gap-2">
                    <Checkbox
                      id={id}
                      checked={isAdmin || policy.roles.includes(role)}
                      disabled={isAdmin || savePolicy.isPending}
                      onCheckedChange={(checked) => toggleRole(role, checked === true)}
                    />
                    <Label htmlFor={id} className="font-normal">
                      {role}
                    </Label>
                  </div>
                );
              })}
            </div>
          }
        />
      ) : null}

      <SettingsRow
        label="Qué ven"
        control={
          <RadioGroup
            aria-label="Qué ven"
            value={policy.detail}
            onValueChange={(value) => update({ detail: value as UsageVisibilityDetail })}
          >
            {DETAILS.map((detail) => (
              <div key={detail.value} className="flex items-center gap-2">
                <RadioGroupItem id={`${baseId}-detalle-${detail.value}`} value={detail.value} aria-label={detail.label} />
                <Label htmlFor={`${baseId}-detalle-${detail.value}`} className="font-normal">
                  {detail.label}
                </Label>
              </div>
            ))}
          </RadioGroup>
        }
      />

      <SettingsRow
        label="Mostrar su límite personal"
        description="Muestra el límite mensual de cada persona en su consumo."
        htmlFor={`${baseId}-limite`}
        control={
          <Switch
            id={`${baseId}-limite`}
            checked={policy.showPersonalLimit}
            disabled={savePolicy.isPending}
            onCheckedChange={(checked) => update({ showPersonalLimit: checked })}
          />
        }
      />

      {showOverrides ? (
        <SettingsRow
          label="Por persona"
          description="Siempre ve su consumo aunque el modo sea Nadie. Nunca no lo ve aunque su rol lo permita."
          control={
            <ul className="flex min-w-0 flex-col gap-2" aria-label="Excepciones por persona">
              {people.map((person) => {
                const id = `${baseId}-persona-${person.id}`;
                return (
                  <li key={person.id} className="flex flex-wrap items-center justify-between gap-3">
                    <Label htmlFor={id} className="font-normal">
                      {person.name}
                      {person.access ? <span className="ml-2 text-muted-foreground">{person.access}</span> : null}
                    </Label>
                    <Select
                      items={OVERRIDE_ITEMS}
                      value={person.override}
                      onValueChange={(value) =>
                        saveOverride.mutate({ staffId: person.id, override: value as UsageVisibilityOverride })
                      }
                    >
                      <SelectTrigger id={id} className="w-[170px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {OVERRIDES.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </li>
                );
              })}
            </ul>
          }
        />
      ) : null}

      {preview ? (
        <SettingsRow
          label={`Así lo verá ${preview.name}`}
          description="Vista previa con la política actual."
          control={
            <div className="flex flex-wrap items-center gap-3" data-slot="usage-visibility-preview">
              <Select
                items={Object.fromEntries(people.map((p) => [p.id, p.name]))}
                value={preview.id}
                onValueChange={(value) => setPreviewId(typeof value === "string" ? value : null)}
              >
                <SelectTrigger aria-label="Persona de la vista previa" className="w-[200px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {people.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Badge variant={previewAllowed ? "default" : "secondary"}>
                {previewAllowed
                  ? `Ve su consumo: ${policy.detail === "tokens_y_costo" ? "tokens y costo estimado" : "solo tokens"}${policy.showPersonalLimit ? " y su límite" : ""}`
                  : "No ve su consumo"}
              </Badge>
            </div>
          }
        />
      ) : null}
    </SettingsSection>
  );
}
