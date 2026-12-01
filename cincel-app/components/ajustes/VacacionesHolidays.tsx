"use client";

import { keepPreviousData, useQuery, type QueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { FormDialog } from "@/components/patterns/FormDialog";
import { SettingsSection } from "@/components/patterns/SettingsSection";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { FormField } from "@/components/ui/shadcn/form-field";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Switch } from "@/components/ui/shadcn/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { Textarea } from "@/components/ui/shadcn/textarea";
import {
  addHolidayAction,
  adjustVacationBalanceAction,
  deleteHolidayAction,
  importHolidaysAction,
  seedLftHolidaysAction,
} from "@/lib/actions/vacation-policy-actions";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { ajustesVacacionesOptions, vacationHolidaysOptions } from "@/lib/query/options/ajustes";
import type { AjustesVacacionesPageData, HolidaysSaved, VacationBalanceRow } from "@/lib/types/vacation-policy";
import type { Holiday } from "@/lib/types/vacations-v2";

const DATE_FORMAT = new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });

/** "lun 1 de febrero" for an ISO date. */
export function holidayDateText(iso: string): string {
  return DATE_FORMAT.format(new Date(`${iso}T00:00:00Z`));
}

export function daysText(n: number): string {
  return n === 1 ? "1 día" : `${n} días`;
}

/** Días festivos: LFT seed, add one company day and import (#1192). */
export function VacacionesHolidays({ initialYear }: { initialYear: number }) {
  const [yearOffset, setYearOffset] = useState(0);
  const year = initialYear + yearOffset;
  const [dialog, setDialog] = useState<"add" | "import" | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({ date: "", name: "", halfDay: false });
  const [text, setText] = useState("");

  const { data: holidays = [] } = useQuery({ ...vacationHolidaysOptions(year), placeholderData: keepPreviousData });

  const write = (client: QueryClient, saved: HolidaysSaved) => {
    client.setQueryData(qk.vacations.holidays(year), saved.holidays);
  };
  const onFormError = setFormError;
  const seed = useActionMutation(seedLftHolidaysAction, {
    setData: write,
    invalidate: [qk.vacations.holidays(year)],
    successToast: (r) => `Días de ley: ${r.added} nuevos, ${r.updated} actualizados`,
  });
  const add = useActionMutation(addHolidayAction, {
    setData: write,
    invalidate: [qk.vacations.holidays(year)],
    successToast: "Día festivo guardado",
    onFormError,
  });
  const imp = useActionMutation(importHolidaysAction, {
    setData: write,
    invalidate: [qk.vacations.holidays(year)],
    successToast: (r) => `Importados: ${r.added} nuevos, ${r.updated} actualizados`,
    onFormError,
  });
  const remove = useActionMutation(deleteHolidayAction, {
    setData: (client, id: string) =>
      client.setQueryData<Holiday[]>(qk.vacations.holidays(year), (prev) => prev?.filter((h) => h.id !== id)),
    invalidate: [qk.vacations.holidays(year)],
    successToast: "Día festivo eliminado",
  });

  return (
    <SettingsSection
      level={3}
      title="Días festivos"
      description="Los conteos de días hábiles dejan fuera estos días; un medio día cuenta 0.5."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={seed.isPending} onClick={() => seed.mutate({ year })}>
            Cargar días de ley {year}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setForm({ date: "", name: "", halfDay: false });
              setFormError(null);
              setDialog("add");
            }}
          >
            Agregar día
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setText("");
              setFormError(null);
              setDialog("import");
            }}
          >
            Importar
          </Button>
        </div>
      }
    >
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" aria-label="Año anterior" onClick={() => setYearOffset((o) => o - 1)}>
          ‹
        </Button>
        <span className="text-sm font-medium tabular-nums" aria-live="polite">
          {year}
        </span>
        <Button type="button" variant="outline" size="sm" aria-label="Año siguiente" onClick={() => setYearOffset((o) => o + 1)}>
          ›
        </Button>
      </div>

      {holidays.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay días festivos en {year}. Carga los días de ley o agrega los de tu empresa.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead className="text-right">
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {holidays.map((holiday) => (
              <TableRow key={holiday.id}>
                <TableCell>{holidayDateText(holiday.date)}</TableCell>
                <TableCell>{holiday.name}</TableCell>
                <TableCell>
                  <Badge variant="secondary">{holiday.kind === "ley" ? "Ley" : holiday.halfDay ? "Empresa · medio día" : "Empresa"}</Badge>
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={remove.isPending}
                    aria-label={`Eliminar ${holiday.name}`}
                    onClick={() => remove.mutate(holiday.id)}
                  >
                    Eliminar
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <FormDialog
        open={dialog === "add"}
        onOpenChange={(open) => setDialog(open ? "add" : null)}
        title="Agregar día festivo"
        submitLabel="Guardar"
        pending={add.isPending}
        error={formError}
        onSubmit={async () => {
          setFormError(null);
          if (!form.date || !form.name.trim()) {
            setFormError("Escribe la fecha y el nombre.");
            return;
          }
          add.mutate(form, { onSuccess: () => setDialog(null) });
        }}
      >
        <FormField className="flex flex-col gap-1.5">
          <Label>Fecha</Label>
          <Input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
        </FormField>
        <FormField className="flex flex-col gap-1.5">
          <Label>Nombre</Label>
          <Input value={form.name} maxLength={120} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        </FormField>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="holiday-half">Medio día</Label>
          <Switch id="holiday-half" checked={form.halfDay} onCheckedChange={(halfDay) => setForm((f) => ({ ...f, halfDay }))} />
        </div>
      </FormDialog>

      <FormDialog
        open={dialog === "import"}
        onOpenChange={(open) => setDialog(open ? "import" : null)}
        title="Importar días festivos"
        description="Una línea por día: fecha (AAAA-MM-DD o DD/MM/AAAA), nombre y, si es medio día, la palabra medio."
        submitLabel="Importar"
        pending={imp.isPending}
        error={formError}
        onSubmit={async () => {
          setFormError(null);
          imp.mutate({ text, year }, { onSuccess: () => setDialog(null) });
        }}
      >
        <FormField className="flex flex-col gap-1.5">
          <Label>Días festivos</Label>
          <Textarea rows={8} value={text} placeholder={"2026-12-24,Nochebuena,medio"} onChange={(e) => setText(e.target.value)} />
        </FormField>
      </FormDialog>
    </SettingsSection>
  );
}

/** Saldos: the ledger balance of each person and "Ajustar saldo" (reason required, logged). */
export function VacacionesBalances({ rows }: { rows: VacationBalanceRow[] }) {
  const [target, setTarget] = useState<VacationBalanceRow | null>(null);
  const [days, setDays] = useState("");
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const adjust = useActionMutation(adjustVacationBalanceAction, {
    setData: (client, saved: VacationBalanceRow) => {
      client.setQueryData<AjustesVacacionesPageData>(ajustesVacacionesOptions().queryKey, (prev) =>
        prev ? { ...prev, balances: prev.balances.map((r) => (r.staffId === saved.staffId ? saved : r)) } : prev,
      );
    },
    invalidate: [qk.me.vacations()],
    successToast: "Saldo ajustado",
    onFormError: setFormError,
  });

  function submit() {
    setFormError(null);
    const value = Number(days.trim().replace(",", "."));
    if (!target) return;
    if (!days.trim() || !Number.isFinite(value) || value === 0) {
      setFormError("Escribe los días a sumar o restar, por ejemplo 2 o -1.5.");
      return;
    }
    if (reason.trim().length < 3) {
      setFormError("Escribe el motivo del ajuste.");
      return;
    }
    adjust.mutate({ staffId: target.staffId, days: value, reason: reason.trim() }, { onSuccess: () => setTarget(null) });
  }

  return (
    <SettingsSection
      level={3}
      title="Saldos"
      description="El saldo es la suma del libro de vacaciones. El valor por persona que ya existía sigue vigente."
    >
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Persona</TableHead>
              <TableHead className="text-right">Antigüedad</TableHead>
              <TableHead className="text-right">Días por año</TableHead>
              <TableHead className="text-right">Disponibles</TableHead>
              <TableHead className="text-right">Tomados</TableHead>
              <TableHead className="text-right">Pendientes</TableHead>
              <TableHead>Por vencer</TableHead>
              <TableHead className="text-right">
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.staffId}>
                <TableCell className="font-medium">{row.name}</TableCell>
                <TableCell className="text-right tabular-nums">{row.balance.seniorityYears === 1 ? "1 año" : `${row.balance.seniorityYears} años`}</TableCell>
                <TableCell className="text-right tabular-nums">{row.overrideDays ?? row.balance.daysPerYear}</TableCell>
                <TableCell className="text-right tabular-nums">{row.balance.available}</TableCell>
                <TableCell className="text-right tabular-nums">{row.balance.taken}</TableCell>
                <TableCell className="text-right tabular-nums">{row.balance.pending}</TableCell>
                <TableCell>
                  {row.balance.expiring ? `${daysText(row.balance.expiring.days)} el ${holidayDateText(row.balance.expiring.on)}` : "—"}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Ajustar saldo de ${row.name}`}
                    onClick={() => {
                      setTarget(row);
                      setDays("");
                      setReason("");
                      setFormError(null);
                    }}
                  >
                    Ajustar saldo
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <FormDialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
        title={target ? `Ajustar saldo de ${target.name}` : "Ajustar saldo"}
        description="Suma o resta días. Queda registrado con tu nombre y el motivo."
        submitLabel="Ajustar"
        pending={adjust.isPending}
        error={formError}
        onSubmit={async () => submit()}
      >
        <FormField className="flex flex-col gap-1.5">
          <Label>Días (usa un signo menos para restar)</Label>
          <Input type="text" inputMode="decimal" value={days} onChange={(e) => setDays(e.target.value)} />
        </FormField>
        <FormField className="flex flex-col gap-1.5">
          <Label>Motivo</Label>
          <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormField>
      </FormDialog>
    </SettingsSection>
  );
}
