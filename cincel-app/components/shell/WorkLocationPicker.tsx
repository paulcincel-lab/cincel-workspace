"use client";

import { useId } from "react";

import { Checkbox } from "@/components/ui/shadcn/checkbox";
import { FormField } from "@/components/ui/shadcn/form-field";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/shadcn/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { officeSites, withSingleOffice, type LocationDraft } from "@/lib/time-tracking/work-location-draft";
import { needsBrowserCheck } from "@/lib/time-tracking/work-location-client";
import { WORK_LOCATION_KINDS, WORK_LOCATION_LABEL, type WorkLocationPickerData } from "@/lib/types/work-location";

/**
 * "¿Dónde trabajas hoy?" (#1193, issue frame 10): Oficina + site, Home office,
 * Obra + project, Otro + free text, and "Recordar mi elección". Controlled by
 * the draft; the sidebar dialog, the login prompt and the Mi espacio
 * correction share it. Plain shadcn controls only.
 */
export type WorkLocationPickerProps = {
  data: WorkLocationPickerData;
  draft: LocationDraft;
  onDraftChange: (draft: LocationDraft) => void;
  /** Show "Recordar mi elección" (the start of the jornada, not a correction). */
  remember?: { checked: boolean; onCheckedChange: (checked: boolean) => void };
  disabled?: boolean;
};

export function WorkLocationPicker({ data, draft, onDraftChange, remember, disabled }: WorkLocationPickerProps) {
  const id = useId();
  const offices = officeSites(data);
  const officeNames = Object.fromEntries(offices.map((site) => [site.id, site.name]));
  const projectNames = Object.fromEntries(data.projects.map((project) => [project.id, project.name]));

  return (
    <div className="flex flex-col gap-3" data-work-location-picker="">
      <fieldset className="flex flex-col gap-2" disabled={disabled}>
        <legend className="sr-only">¿Dónde trabajas hoy?</legend>
        <RadioGroup
          value={draft.kind ?? ""}
          onValueChange={(value) => {
            const kind = WORK_LOCATION_KINDS.find((candidate) => candidate === value);
            if (kind) onDraftChange(withSingleOffice({ ...draft, kind }, data));
          }}
          className="grid grid-cols-2 gap-2"
          aria-label="Ubicación de trabajo"
        >
          {WORK_LOCATION_KINDS.map((kind) => (
            <Label key={kind} className="flex items-center gap-2 rounded-md border border-border p-2.5 font-normal">
              <RadioGroupItem value={kind} />
              {WORK_LOCATION_LABEL[kind]}
            </Label>
          ))}
        </RadioGroup>
      </fieldset>

      {draft.kind === "oficina" && offices.length > 0 ? (
        <FormField className="flex flex-col gap-1.5">
          <Label>Sitio</Label>
          <Select
            items={officeNames}
            value={draft.siteId ?? ""}
            onValueChange={(value) => {
              if (typeof value === "string") onDraftChange({ ...draft, siteId: value });
            }}
            disabled={disabled}
          >
            <SelectTrigger>
              <SelectValue placeholder="Elige un sitio" />
            </SelectTrigger>
            <SelectContent>
              {offices.map((site) => (
                <SelectItem key={site.id} value={site.id}>
                  {site.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      ) : null}

      {draft.kind === "obra" && data.projects.length > 0 ? (
        <FormField className="flex flex-col gap-1.5">
          <Label>Proyecto</Label>
          <Select
            items={projectNames}
            value={draft.projectId ?? ""}
            onValueChange={(value) => {
              if (typeof value === "string") onDraftChange({ ...draft, projectId: value });
            }}
            disabled={disabled}
          >
            <SelectTrigger>
              <SelectValue placeholder="Elige un proyecto" />
            </SelectTrigger>
            <SelectContent>
              {data.projects.map((project) => (
                <SelectItem key={project.id} value={project.id}>
                  {project.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      ) : null}

      {draft.kind === "otro" ? (
        <FormField className="flex flex-col gap-1.5">
          <Label>¿Dónde?</Label>
          <Input
            value={draft.otherLabel}
            maxLength={120}
            placeholder="Visita a proveedor"
            disabled={disabled}
            onChange={(event) => onDraftChange({ ...draft, otherLabel: event.target.value })}
          />
        </FormField>
      ) : null}

      {draft.kind && needsBrowserCheck(draft.kind, data.verifyEnabled) ? (
        <p className="text-xs text-muted-foreground">
          {data.verifyRequired ? "Comprobaremos" : "Si lo permites, comprobaremos"} con tu navegador si estás en el sitio.
          Solo guardamos si estás dentro o fuera, nunca tu ubicación.
        </p>
      ) : null}

      {remember ? (
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${id}-remember`}
            checked={remember.checked}
            onCheckedChange={(checked) => remember.onCheckedChange(checked === true)}
            disabled={disabled}
          />
          <Label htmlFor={`${id}-remember`} className="font-normal">
            Recordar mi elección
          </Label>
        </div>
      ) : null}
    </div>
  );
}
