"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { useId, useState } from "react";

import { Field, FieldGrid, AdminPageHeading, TonePill } from "@/components/ajustes/AdminFields";
import { SettingsSaveBar } from "@/components/ajustes/SettingsSaveBar";
import { SettingsRow } from "@/components/patterns/SettingsRow";
import { SettingsSection } from "@/components/patterns/SettingsSection";
import { Alert, AlertDescription } from "@/components/ui/shadcn/alert";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/shadcn/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { Switch } from "@/components/ui/shadcn/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import {
  applyPositionWorkDefaultsAction,
  saveStaffWorkDefaultsAction,
  saveWorkLocationSettingsAction,
  saveWorkSiteAction,
  syncObraSitesAction,
} from "@/lib/actions/work-location-settings-actions";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { ajustesUbicacionesOptions } from "@/lib/query/options/ajustes";
import {
  ASK_OPTIONS,
  VERIFY_PRIVACY_NOTE,
  VISIBILITY_OPTIONS,
  changedPolicyCount,
  parseHomeDays,
  parseOptionalNumber,
  parseRadius,
} from "@/lib/time-tracking/work-location-form";
import type { WorkLocationSettings } from "@/lib/time-tracking/work-location-settings";
import type { UbicacionesPerson } from "@/lib/types/ajustes-ubicaciones";
import { WORK_LOCATION_KINDS, WORK_LOCATION_LABEL, type WorkLocationKind, type WorkSite } from "@/lib/types/work-location";

const INVALIDATE = [qk.ajustes.page("ubicaciones")];
const NONE = "none";
const KIND_ITEMS: Record<string, string> = {
  [NONE]: "Sin predeterminado",
  ...Object.fromEntries(WORK_LOCATION_KINDS.map((kind) => [kind, WORK_LOCATION_LABEL[kind]])),
};

function siteItems(sites: WorkSite[]): Record<string, string> {
  return { [NONE]: "Sin sitio", ...Object.fromEntries(sites.map((site) => [site.id, site.name])) };
}

function ItemSelect({
  id,
  label,
  items,
  value,
  onChange,
  disabled,
}: {
  id: string;
  /** Accessible name when the control has no visible label. */
  label?: string;
  items: Record<string, string>;
  value: string;
  onChange(value: string): void;
  disabled?: boolean;
}) {
  return (
    <Select items={items} value={value} disabled={disabled} onValueChange={(next) => typeof next === "string" && onChange(next)}>
      <SelectTrigger id={id} aria-label={label} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(items).map(([key, text]) => (
          <SelectItem key={key} value={key}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Ajustes › Administración › Ubicaciones (#1193): company sites, obras taken
 * from Proyectos, the rules, the defaults per person and puesto, and who sees
 * others' locations. The saved data is `qk.ajustes.page('ubicaciones')`,
 * hydrated by the page. The rules, the obras toggle and the privacy share one
 * draft and one save bar; each site and each person saves on its own row.
 */
export function UbicacionesClient() {
  const { data } = useSuspenseQuery(ajustesUbicacionesOptions());
  const [draft, setDraft] = useState<WorkLocationSettings>(() => data.settings);
  const [error, setError] = useState<string | null>(null);
  const dirtyCount = changedPolicyCount(data.settings, draft);

  const save = useActionMutation(saveWorkLocationSettingsAction, {
    invalidate: INVALIDATE,
    onFormError: setError,
    successToast: "Cambios guardados",
  });

  const offices = data.sites.filter((site) => site.kind === "oficina");
  const obras = data.sites.filter((site) => site.kind === "obra");

  return (
    <div className="flex flex-col gap-4">
      <AdminPageHeading
        title="Ubicaciones"
        description="Dónde trabaja el equipo durante la jornada: sitios, reglas, valores predeterminados y privacidad."
      />
      <OfficesSection offices={offices} />
      <ObrasSection obras={obras} draft={draft} onChange={setDraft} />
      <RulesSection draft={draft} onChange={setDraft} />
      <DefaultsSection people={data.people} positions={data.positions} offices={offices} />
      <PrivacySection draft={draft} onChange={setDraft} />
      <SettingsSaveBar
        dirtyCount={dirtyCount}
        saving={save.isPending}
        onDiscard={() => {
          setError(null);
          setDraft(data.settings);
        }}
        onSave={() => {
          if (save.isPending) return;
          setError(null);
          save.mutate(draft);
        }}
        saveLabel="Guardar cambios"
        error={error}
      />
    </div>
  );
}

type DraftProps = { draft: WorkLocationSettings; onChange(next: WorkLocationSettings): void };

// ── Sitios de la empresa ────────────────────────────────────────────────────

function OfficesSection({ offices }: { offices: WorkSite[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <SettingsSection
      title="Sitios de la empresa"
      description="Oficinas donde se puede iniciar la jornada. El radio se usa en la verificación opcional del navegador."
      level={3}
      actions={
        <Button type="button" variant="outline" size="sm" disabled={adding} onClick={() => setAdding(true)}>
          Añadir sitio
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {offices.length === 0 && !adding ? (
          <p className="text-sm text-muted-foreground">Todavía no hay sitios. Añade la primera oficina.</p>
        ) : null}
        {offices.map((site) => (
          <SiteEditor key={site.id} site={site} />
        ))}
        {adding ? <SiteEditor site={null} onDone={() => setAdding(false)} /> : null}
      </div>
    </SettingsSection>
  );
}

/** One site: an office (all fields), or an obra (radius, coordinates and active; name and address follow the project). */
function SiteEditor({ site, onDone }: { site: WorkSite | null; onDone?: () => void }) {
  const baseId = useId();
  const isObra = site?.kind === "obra";
  const [name, setName] = useState(() => site?.name ?? "");
  const [address, setAddress] = useState(() => site?.address ?? "");
  const [radius, setRadius] = useState(() => String(site?.radiusM ?? 150));
  const [lat, setLat] = useState(() => (site?.lat == null ? "" : String(site.lat)));
  const [lng, setLng] = useState(() => (site?.lng == null ? "" : String(site.lng)));
  const [active, setActive] = useState(() => site?.active ?? true);
  const [error, setError] = useState<string | null>(null);

  const mutation = useActionMutation(saveWorkSiteAction, {
    invalidate: INVALIDATE,
    onFormError: setError,
    successToast: "Sitio guardado",
    setData: () => onDone?.(),
  });

  function submit() {
    const radiusM = parseRadius(radius);
    const latValue = parseOptionalNumber(lat);
    const lngValue = parseOptionalNumber(lng);
    if (!name.trim()) return setError("Escribe el nombre del sitio.");
    if (radiusM === undefined) return setError("El radio va de 10 a 5000 metros.");
    if (latValue === undefined || (latValue !== null && Math.abs(latValue) > 90)) return setError("La latitud debe estar entre -90 y 90.");
    if (lngValue === undefined || (lngValue !== null && Math.abs(lngValue) > 180)) return setError("La longitud debe estar entre -180 y 180.");
    setError(null);
    mutation.mutate({
      id: site?.id,
      name: name.trim(),
      address: address.trim() || null,
      radiusM,
      lat: latValue,
      lng: lngValue,
      active,
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-4" data-slot="work-site">
      <FieldGrid columns={2}>
        <Field htmlFor={`${baseId}-name`} label="Nombre">
          <Input id={`${baseId}-name`} value={name} disabled={isObra} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field htmlFor={`${baseId}-address`} label="Dirección">
          <Input id={`${baseId}-address`} value={address} disabled={isObra} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <Field htmlFor={`${baseId}-radius`} label="Radio de verificación (m)">
          <Input id={`${baseId}-radius`} inputMode="numeric" value={radius} onChange={(e) => setRadius(e.target.value)} />
        </Field>
        <Field htmlFor={`${baseId}-lat`} label="Latitud del sitio" hint="Opcional; necesaria para la verificación.">
          <Input id={`${baseId}-lat`} inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} />
        </Field>
        <Field htmlFor={`${baseId}-lng`} label="Longitud del sitio">
          <Input id={`${baseId}-lng`} inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} />
        </Field>
      </FieldGrid>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Switch id={`${baseId}-active`} checked={active} onCheckedChange={setActive} />
          <Label htmlFor={`${baseId}-active`}>Activo</Label>
        </div>
        <div className="flex items-center gap-2">
          {!site && onDone ? (
            <Button type="button" variant="ghost" size="sm" onClick={onDone}>
              Cancelar
            </Button>
          ) : null}
          <Button type="button" size="sm" disabled={mutation.isPending} onClick={submit}>
            {site ? "Guardar sitio" : "Añadir sitio"}
          </Button>
        </div>
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

// ── Obras ───────────────────────────────────────────────────────────────────

function ObrasSection({ obras, draft, onChange }: DraftProps & { obras: WorkSite[] }) {
  const toggleId = useId();
  const sync = useActionMutation(syncObraSitesAction, {
    invalidate: INVALIDATE,
    successToast: (result) => (result.changed > 0 ? `Obras actualizadas (${result.changed})` : "Las obras ya estaban al día"),
  });
  return (
    <SettingsSection
      title="Obras"
      description="Se toman de los proyectos que tienen dirección."
      level={3}
      actions={
        draft.useProjectAddressAsSite ? (
          <Button type="button" variant="outline" size="sm" disabled={sync.isPending} onClick={() => sync.mutate({})}>
            Actualizar obras
          </Button>
        ) : null
      }
    >
      <SettingsRow
        label="Usar la dirección del proyecto como sitio de obra"
        description="Cada proyecto con dirección aparece como una obra donde se puede trabajar. Se aplica al guardar."
        htmlFor={toggleId}
        control={
          <Switch
            id={toggleId}
            checked={draft.useProjectAddressAsSite}
            onCheckedChange={(checked) => onChange({ ...draft, useProjectAddressAsSite: checked })}
          />
        }
      />
      {draft.useProjectAddressAsSite ? (
        <div className="flex flex-col gap-4">
          {obras.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ningún proyecto con dirección todavía. Guarda los cambios o usa «Actualizar obras».</p>
          ) : null}
          {obras.map((site) => (
            <SiteEditor key={site.id} site={site} />
          ))}
        </div>
      ) : null}
    </SettingsSection>
  );
}

// ── Reglas ──────────────────────────────────────────────────────────────────

function RulesSection({ draft, onChange }: DraftProps) {
  const askId = useId();
  const changeId = useId();
  const verifyId = useId();
  const requireId = useId();
  return (
    <SettingsSection title="Reglas" description="Cuándo se pregunta la ubicación y qué se puede hacer durante la jornada." level={3}>
      <SettingsRow
        label="Preguntar la ubicación al iniciar la jornada"
        htmlFor={askId}
        control={
          <div className="w-48">
            <ItemSelect
              id={askId}
              label="Preguntar la ubicación"
              items={ASK_OPTIONS}
              value={draft.ask}
              onChange={(value) => onChange({ ...draft, ask: value as WorkLocationSettings["ask"] })}
            />
          </div>
        }
      />
      <SettingsRow
        label="Permitir cambiar la ubicación durante el día"
        description="Muestra «Cambiar ubicación» en la jornada en curso."
        htmlFor={changeId}
        control={<Switch id={changeId} checked={draft.allowChange} onCheckedChange={(checked) => onChange({ ...draft, allowChange: checked })} />}
      />
      <SettingsRow
        label="Verificar con la ubicación del navegador"
        description="Solo para Oficina y Obra, y solo si la persona lo acepta."
        htmlFor={verifyId}
        control={
          <Switch
            id={verifyId}
            checked={draft.verify.enabled}
            onCheckedChange={(checked) =>
              onChange({ ...draft, verify: { enabled: checked, requireForOficinaObra: checked && draft.verify.requireForOficinaObra } })
            }
          />
        }
      />
      <SettingsRow
        label="Exigir la verificación en Oficina y Obra"
        htmlFor={requireId}
        control={
          <Switch
            id={requireId}
            checked={draft.verify.requireForOficinaObra}
            disabled={!draft.verify.enabled}
            onCheckedChange={(checked) => onChange({ ...draft, verify: { ...draft.verify, requireForOficinaObra: checked } })}
          />
        }
      />
      <p className="text-sm text-muted-foreground">{VERIFY_PRIVACY_NOTE}</p>
    </SettingsSection>
  );
}

// ── Predeterminados por persona y puesto ────────────────────────────────────

type DefaultsFormValue = { kind: string; siteId: string; days: string };

function DefaultsFields({
  idBase,
  value,
  onChange,
  offices,
}: {
  idBase: string;
  value: DefaultsFormValue;
  onChange(next: DefaultsFormValue): void;
  offices: WorkSite[];
}) {
  return (
    <>
      <div className="min-w-40">
        <ItemSelect
          id={`${idBase}-kind`}
          label="Ubicación predeterminada"
          items={KIND_ITEMS}
          value={value.kind}
          onChange={(kind) => onChange({ ...value, kind, siteId: kind === "oficina" ? value.siteId : NONE })}
        />
      </div>
      <div className="min-w-40">
        <ItemSelect
          id={`${idBase}-site`}
          label="Sitio predeterminado"
          items={siteItems(offices)}
          value={value.siteId}
          disabled={value.kind !== "oficina"}
          onChange={(siteId) => onChange({ ...value, siteId })}
        />
      </div>
      <Input
        id={`${idBase}-days`}
        aria-label="Días de home office por semana"
        className="w-28"
        inputMode="numeric"
        placeholder="Sin límite"
        value={value.days}
        onChange={(e) => onChange({ ...value, days: e.target.value })}
      />
    </>
  );
}

function toDefaultsInput(value: DefaultsFormValue): { ok: true; input: { defaultKind: WorkLocationKind | null; defaultSiteId: string | null; homeOfficeDaysPerWeek: number | null } } | { ok: false; error: string } {
  const days = parseHomeDays(value.days);
  if (days === undefined) return { ok: false, error: "Los días de home office van de 0 a 7." };
  const kind = value.kind === NONE ? null : (value.kind as WorkLocationKind);
  return {
    ok: true,
    input: { defaultKind: kind, defaultSiteId: kind === "oficina" && value.siteId !== NONE ? value.siteId : null, homeOfficeDaysPerWeek: days },
  };
}

function DefaultsSection({
  people,
  positions,
  offices,
}: {
  people: UbicacionesPerson[];
  positions: Array<{ id: string; name: string }>;
  offices: WorkSite[];
}) {
  const baseId = useId();
  const [positionId, setPositionId] = useState<string>(NONE);
  const [form, setForm] = useState<DefaultsFormValue>({ kind: NONE, siteId: NONE, days: "" });
  const [error, setError] = useState<string | null>(null);
  const apply = useActionMutation(applyPositionWorkDefaultsAction, {
    invalidate: INVALIDATE,
    onFormError: setError,
    successToast: (result) => `Aplicado a ${result.count} ${result.count === 1 ? "persona" : "personas"}`,
  });
  const positionItems: Record<string, string> = { [NONE]: "Elige un puesto", ...Object.fromEntries(positions.map((p) => [p.id, p.name])) };

  function submit() {
    const parsed = toDefaultsInput(form);
    if (positionId === NONE) return setError("Elige un puesto.");
    if (!parsed.ok) return setError(parsed.error);
    setError(null);
    apply.mutate({ positionId, ...parsed.input });
  }

  return (
    <SettingsSection
      title="Predeterminados por persona y puesto"
      description="La ubicación que se sugiere al iniciar la jornada y los días de home office por semana. El reporte marca los días que pasan del límite; no se bloquea nada."
      level={3}
    >
      <div className="flex flex-col gap-2 rounded-lg border border-border p-4">
        <p className="text-sm font-medium">Aplicar a todo un puesto</p>
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-48">
            <ItemSelect id={`${baseId}-position`} label="Puesto" items={positionItems} value={positionId} onChange={setPositionId} />
          </div>
          <DefaultsFields idBase={`${baseId}-apply`} value={form} onChange={setForm} offices={offices} />
          <Button type="button" size="sm" disabled={apply.isPending} onClick={submit}>
            Aplicar al puesto
          </Button>
        </div>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      {people.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay personas activas.</p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Persona</TableHead>
                <TableHead>Ubicación</TableHead>
                <TableHead>Sitio</TableHead>
                <TableHead>Home office por semana</TableHead>
                <TableHead>
                  <span className="sr-only">Acciones</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {people.map((person) => (
                <PersonRow key={person.staffId} person={person} offices={offices} />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </SettingsSection>
  );
}

function PersonRow({ person, offices }: { person: UbicacionesPerson; offices: WorkSite[] }) {
  const [form, setForm] = useState<DefaultsFormValue>(() => ({
    kind: person.defaults?.defaultKind ?? NONE,
    siteId: person.defaults?.defaultSiteId ?? NONE,
    days: person.defaults?.homeOfficeDaysPerWeek == null ? "" : String(person.defaults.homeOfficeDaysPerWeek),
  }));
  const [error, setError] = useState<string | null>(null);
  const mutation = useActionMutation(saveStaffWorkDefaultsAction, {
    invalidate: INVALIDATE,
    onFormError: setError,
    successToast: "Predeterminado guardado",
  });

  function submit() {
    const parsed = toDefaultsInput(form);
    if (!parsed.ok) return setError(parsed.error);
    setError(null);
    mutation.mutate({ staffId: person.staffId, ...parsed.input });
  }

  const idBase = `person-${person.staffId}`;
  return (
    <TableRow>
      <TableCell className="font-medium">{person.name}</TableCell>
      <DefaultsCells idBase={idBase} name={person.name} value={form} onChange={setForm} offices={offices} />
      <TableCell>
        <div className="flex items-center justify-end gap-2">
          {error ? <TonePill tone="destructive">{error}</TonePill> : null}
          <Button type="button" size="sm" variant="outline" disabled={mutation.isPending} onClick={submit}>
            Guardar
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}

function DefaultsCells({
  idBase,
  name,
  value,
  onChange,
  offices,
}: {
  idBase: string;
  name: string;
  value: DefaultsFormValue;
  onChange(next: DefaultsFormValue): void;
  offices: WorkSite[];
}) {
  const sites = siteItems(offices);
  return (
    <>
      <TableCell>
        <ItemSelect
          id={`${idBase}-kind`}
          label={`Ubicación predeterminada de ${name}`}
          items={KIND_ITEMS}
          value={value.kind}
          onChange={(kind) => onChange({ ...value, kind, siteId: kind === "oficina" ? value.siteId : NONE })}
        />
      </TableCell>
      <TableCell>
        <ItemSelect
          id={`${idBase}-site`}
          label={`Sitio predeterminado de ${name}`}
          items={sites}
          value={value.siteId}
          disabled={value.kind !== "oficina"}
          onChange={(siteId) => onChange({ ...value, siteId })}
        />
      </TableCell>
      <TableCell>
        <Input
          id={`${idBase}-days`}
          aria-label={`Días de home office por semana de ${name}`}
          className="w-28"
          inputMode="numeric"
          placeholder="Sin límite"
          value={value.days}
          onChange={(e) => onChange({ ...value, days: e.target.value })}
        />
      </TableCell>
    </>
  );
}

// ── Privacidad ──────────────────────────────────────────────────────────────

function PrivacySection({ draft, onChange }: DraftProps) {
  const baseId = useId();
  return (
    <SettingsSection title="Privacidad" description="Quién puede ver dónde trabajan los demás. Cada persona siempre ve sus propias ubicaciones." level={3}>
      <RadioGroup
        value={draft.visibility}
        onValueChange={(value) => onChange({ ...draft, visibility: value as WorkLocationSettings["visibility"] })}
        aria-label="Quién ve las ubicaciones de los demás"
        className="flex flex-col gap-3"
      >
        {VISIBILITY_OPTIONS.map((option) => {
          const id = `${baseId}-${option.value}`;
          return (
            <div key={option.value} className="flex items-start gap-3">
              <RadioGroupItem id={id} value={option.value} aria-describedby={`${id}-hint`} className="mt-0.5" />
              <div className="flex flex-col gap-0.5">
                <Label htmlFor={id}>{option.label}</Label>
                <p id={`${id}-hint`} className="text-sm text-muted-foreground">
                  {option.description}
                </p>
              </div>
            </div>
          );
        })}
      </RadioGroup>
    </SettingsSection>
  );
}
