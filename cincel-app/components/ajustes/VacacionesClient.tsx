"use client";

import { useSuspenseQuery, type QueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { AdminPageHeading } from "@/components/ajustes/AdminFields";
import { VacacionesBalances, VacacionesHolidays } from "@/components/ajustes/VacacionesHolidays";
import { FormDialog } from "@/components/patterns/FormDialog";
import { SettingsRow } from "@/components/patterns/SettingsRow";
import { SettingsSection } from "@/components/patterns/SettingsSection";
import { Alert, AlertDescription } from "@/components/ui/shadcn/alert";
import { Button } from "@/components/ui/shadcn/button";
import { FormField } from "@/components/ui/shadcn/form-field";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { Switch } from "@/components/ui/shadcn/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/shadcn/table";
import { createAbsenceTypeAction, saveVacationPolicyAction, updateAbsenceTypeAction } from "@/lib/actions/vacation-policy-actions";
import { useActionMutation } from "@/lib/query/mutation";
import { qk } from "@/lib/query/keys";
import { ajustesVacacionesOptions } from "@/lib/query/options/ajustes";
import type { AjustesVacacionesPageData } from "@/lib/types/vacation-policy";
import type { AbsenceType, VacationPolicy } from "@/lib/types/vacations-v2";
import {
  draftFromPolicy,
  parsePolicyDraft,
  type PolicyDraft,
  type PolicyDraftErrors,
} from "@/lib/vacations/policy-draft";

export const APPROVER_LABEL: Record<VacationPolicy["approval"]["approver"], string> = {
  lider_directo: "Líder directo del puesto",
  direccion: "Dirección",
  permiso: "Cualquiera con el permiso",
};

export const PERIOD_LABEL: Record<VacationPolicy["period"], string> = {
  aniversario: "Por aniversario laboral",
  anio_calendario: "Por año calendario",
};

const PAGE_KEY = qk.ajustes.page("vacaciones");

function yearsText(row: { fromYear: number; toYear: number | null }): string {
  if (row.toYear === null) return `${row.fromYear} en adelante`;
  return row.toYear === row.fromYear ? `${row.fromYear}` : `${row.fromYear} a ${row.toYear}`;
}

/** Ajustes › Administración › Vacaciones (#1192): policy, absence types, holidays and balances. */
export function VacacionesClient() {
  const { data } = useSuspenseQuery(ajustesVacacionesOptions());
  return (
    <div className="flex flex-col gap-5">
      <AdminPageHeading
        title="Vacaciones"
        description="Días por antigüedad, tipos de ausencia, días festivos, aprobación y saldos del equipo."
      />
      <PolicySection policy={data.policy} />
      <AbsenceTypesSection types={data.absenceTypes} />
      <VacacionesHolidays initialYear={data.holidaysYear} />
      <VacacionesBalances rows={data.balances} />
    </div>
  );
}

function PolicySection({ policy }: { policy: VacationPolicy }) {
  const ids = { extra: useId(), expire: useId(), carry: useId(), second: useId(), notice: useId(), area: useId() };
  const [draft, setDraft] = useState<PolicyDraft>(() => draftFromPolicy(policy));
  const [errors, setErrors] = useState<PolicyDraftErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const save = useActionMutation(saveVacationPolicyAction, {
    setData: (client, saved: VacationPolicy) => {
      client.setQueryData<AjustesVacacionesPageData>(PAGE_KEY, (prev) => (prev ? { ...prev, policy: saved } : prev));
      setDraft(draftFromPolicy(saved));
    },
    invalidate: [qk.me.vacations(), qk.vacations.policy(), PAGE_KEY],
    successToast: "Política de vacaciones guardada",
    onFormError: setFormError,
  });

  const set = <K extends keyof PolicyDraft>(key: K, value: PolicyDraft[K]) => setDraft((prev) => ({ ...prev, [key]: value }));

  function submit() {
    setFormError(null);
    const parsed = parsePolicyDraft(draft, policy);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    save.mutate(parsed.value);
  }

  const extra = Number(draft.extraDays.replace(",", ".")) || 0;
  const numberField = (id: string, key: keyof PolicyDraft, width = "w-24") => (
    <div className="flex flex-col gap-1">
      <Input
        id={id}
        type="text"
        inputMode="decimal"
        className={width}
        value={draft[key]}
        aria-invalid={errors[key] ? true : undefined}
        aria-describedby={errors[key] ? `${id}-error` : undefined}
        onChange={(event) => set(key, event.target.value as PolicyDraft[typeof key])}
      />
      {errors[key] ? (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {errors[key]}
        </p>
      ) : null}
    </div>
  );

  return (
    <SettingsSection
      level={3}
      title="Política de vacaciones"
      description="La tabla de la Ley Federal del Trabajo 2023 está activa; puedes sumar días extra de la empresa."
      actions={
        <Button type="button" onClick={submit} disabled={save.isPending}>
          {save.isPending ? "Guardando…" : "Guardar"}
        </Button>
      }
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Años de antigüedad</TableHead>
            <TableHead className="text-right">Días por año</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {policy.seniorityTable.map((row) => (
            <TableRow key={row.fromYear}>
              <TableCell>{yearsText(row)}</TableCell>
              <TableCell className="text-right">{row.days + extra}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="text-sm text-muted-foreground">
        La prima vacacional (25 %) es solo informativa; la nómina queda fuera de Cincel.
      </p>

      <SettingsRow label="Días extra de la empresa" description="Se suman a cada fila de la tabla." htmlFor={ids.extra} control={numberField(ids.extra, "extraDays")} />
      <SettingsRow
        label="Periodo"
        description="Cuándo se otorgan los días."
        control={
          <Select
            items={PERIOD_LABEL}
            value={draft.period}
            onValueChange={(v) => {
              if (v === "aniversario" || v === "anio_calendario") set("period", v);
            }}
          >
            <SelectTrigger aria-label="Periodo" className="w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(PERIOD_LABEL).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
      <SettingsRow label="Arrastre: máximo de días" description="Días que pasan al siguiente periodo." htmlFor={ids.carry} control={numberField(ids.carry, "carryMaxDays")} />
      <SettingsRow label="Arrastre: meses para vencer" description="Los días arrastrados vencen después de estos meses." htmlFor={ids.expire} control={numberField(ids.expire, "carryExpireMonths")} />
      <SettingsRow
        label="Quién aprueba"
        control={
          <Select
            items={APPROVER_LABEL}
            value={draft.approver}
            onValueChange={(v) => {
              if (v === "lider_directo" || v === "direccion" || v === "permiso") set("approver", v);
            }}
          >
            <SelectTrigger aria-label="Quién aprueba" className="w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(APPROVER_LABEL).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
      <SettingsRow label="Segundo nivel desde (días)" description="Vacío: un solo nivel de aprobación." htmlFor={ids.second} control={numberField(ids.second, "secondLevelAboveDays")} />
      <SettingsRow label="Aviso mínimo (días)" htmlFor={ids.notice} control={numberField(ids.notice, "minNoticeDays")} />
      <SettingsRow label="Máximo de personas de un área fuera a la vez" description="Vacío: sin límite." htmlFor={ids.area} control={numberField(ids.area, "maxAreaOut")} />

      {formError ? (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}
    </SettingsSection>
  );
}

type FlagKey = "paid" | "deductsVacation" | "requiresAttachment" | "allowsHalfDay" | "allowsHours" | "active";

const FLAG_COLUMNS: ReadonlyArray<{ key: FlagKey; label: string }> = [
  { key: "paid", label: "Con goce" },
  { key: "deductsVacation", label: "Descuenta vacaciones" },
  { key: "requiresAttachment", label: "Requiere adjunto" },
  { key: "allowsHalfDay", label: "Medio día" },
  { key: "allowsHours", label: "Por horas" },
  { key: "active", label: "Activo" },
];

const NEW_TYPE: Omit<AbsenceType, "id" | "key" | "legacyKind" | "sortOrder"> = {
  name: "",
  paid: true,
  deductsVacation: false,
  requiresAttachment: false,
  allowsHalfDay: false,
  allowsHours: false,
  active: true,
};

function AbsenceTypesSection({ types }: { types: AbsenceType[] }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(NEW_TYPE);
  const [formError, setFormError] = useState<string | null>(null);

  const replace = (client: QueryClient, saved: AbsenceType) =>
    client.setQueryData<AjustesVacacionesPageData>(PAGE_KEY, (prev) =>
      prev
        ? {
            ...prev,
            absenceTypes: prev.absenceTypes.some((t) => t.id === saved.id)
              ? prev.absenceTypes.map((t) => (t.id === saved.id ? saved : t))
              : [...prev.absenceTypes, saved],
          }
        : prev,
    );

  const update = useActionMutation(updateAbsenceTypeAction, {
    setData: replace,
    invalidate: [qk.vacations.types()],
  });
  const create = useActionMutation(createAbsenceTypeAction, {
    setData: replace,
    invalidate: [qk.vacations.types()],
    successToast: "Tipo de ausencia creado",
    onFormError: setFormError,
  });

  return (
    <SettingsSection
      level={3}
      title="Tipos de ausencia"
      description="Cada tipo define si es con goce, si descuenta vacaciones y qué necesita la solicitud."
      actions={
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setDraft(NEW_TYPE);
            setFormError(null);
            setOpen(true);
          }}
        >
          Agregar tipo
        </Button>
      }
    >
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tipo</TableHead>
              {FLAG_COLUMNS.map((col) => (
                <TableHead key={col.key} className="text-center">
                  {col.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {types.map((type) => (
              <TableRow key={type.id}>
                <TableCell className="font-medium">{type.name}</TableCell>
                {FLAG_COLUMNS.map((col) => (
                  <TableCell key={col.key} className="text-center">
                    <Switch
                      aria-label={`${col.label}: ${type.name}`}
                      checked={type[col.key]}
                      disabled={update.isPending}
                      onCheckedChange={(checked) => update.mutate({ id: type.id, patch: { [col.key]: checked } })}
                    />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="Nuevo tipo de ausencia"
        submitLabel="Crear tipo"
        pending={create.isPending}
        error={formError}
        onSubmit={async () => {
          setFormError(null);
          if (!draft.name.trim()) {
            setFormError("Escribe el nombre del tipo.");
            return;
          }
          create.mutate(draft, { onSuccess: () => setOpen(false) });
        }}
      >
        <FormField className="flex flex-col gap-1.5">
          <Label>Nombre</Label>
          <Input value={draft.name} maxLength={80} onChange={(event) => setDraft((d) => ({ ...d, name: event.target.value }))} />
        </FormField>
        {FLAG_COLUMNS.map((col) => (
          <div key={col.key} className="flex items-center justify-between gap-3">
            <Label>{col.label}</Label>
            <Switch
              aria-label={col.label}
              checked={draft[col.key]}
              onCheckedChange={(checked) => setDraft((d) => ({ ...d, [col.key]: checked }))}
            />
          </div>
        ))}
      </FormDialog>
    </SettingsSection>
  );
}
