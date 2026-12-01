"use client";

import { CalendarPlus, Paperclip, X } from "lucide-react";
import { useState } from "react";

import { isIsoDay } from "@/components/biblioteca/vacation-format";
import { FormSheet } from "@/components/patterns/FormSheet";
import DrivePickerDialog, { type DrivePickerEntry } from "@/components/recursos/DrivePickerDialog";
import { Alert, AlertDescription } from "@/components/ui/shadcn/alert";
import { Button } from "@/components/ui/shadcn/button";
import { FormField } from "@/components/ui/shadcn/form-field";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/shadcn/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { requestVacationAction } from "@/lib/actions/vacations-actions";
import { actionErrorText } from "@/lib/errors";
import { getDriveId } from "@/lib/google/drive-url";
import { useDriveStatus } from "@/lib/google/use-drive-status";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { VACATIONS_ABSENCES_PREFIX } from "@/lib/query/options/biblioteca";
import type { VacationDuration, VacationHalf } from "@/lib/types/vacations-v2";
import { approverText, formatDays, impactLine, type MyTimeOff } from "@/lib/vacations/time-off";
import type { TimeOffRequestInput } from "@/lib/vacations/time-off-inputs";
import { countVacationDays } from "@/lib/vacations/working-days";

export type TimeOffRequestFormProps = { timeOff: MyTimeOff };

type Attachment = NonNullable<TimeOffRequestInput["attachment"]>;

type Draft = {
  typeId: string;
  from: string;
  to: string;
  duration: VacationDuration;
  half: VacationHalf;
  fromTime: string;
  toTime: string;
  comment: string;
  link: string;
  picked: DrivePickerEntry | null;
};

function emptyDraft(typeId: string): Draft {
  return { typeId, from: "", to: "", duration: "dia", half: "am", fromTime: "09:00", toTime: "13:00", comment: "", link: "", picked: null };
}

/** The Drive file behind the draft: the picked one, or the one a pasted link names; null when there is none. */
function draftAttachment(draft: Draft): Attachment | null {
  const link = draft.link.trim();
  if (draft.picked && draft.picked.webViewLink === link) {
    const p = draft.picked;
    return {
      googleFileId: p.id,
      fileName: p.name,
      mimeType: p.mimeType,
      iconLink: p.iconLink,
      thumbnailLink: p.thumbnailLink,
      webViewLink: p.webViewLink,
      sizeBytes: p.sizeBytes ?? null,
      syncedAt: new Date().toISOString(),
    };
  }
  const id = link ? getDriveId(link) : null;
  if (!id) return null;
  return {
    googleFileId: id,
    fileName: null,
    mimeType: null,
    iconLink: null,
    thumbnailLink: null,
    webViewLink: `https://drive.google.com/file/d/${id}/view`,
    syncedAt: new Date().toISOString(),
  };
}

/**
 * "Solicitar tiempo libre" on `FormSheet`: Tipo (the admin's list), dates, how
 * much of the day (Día completo, Medio día mañana o tarde, Por horas), the
 * supporting document (required when the type asks for it), Comentario and
 * who approves. The live count leaves out weekends and holidays; the impact
 * line says what is left of the balance. The server counts again. Errors
 * (`OVERLAP`, `ATTACHMENT_REQUIRED`, …) show inline. On success the list and
 * the balance refetch.
 */
export function TimeOffRequestForm({ timeOff }: TimeOffRequestFormProps) {
  const firstTypeId = timeOff.types[0]?.id ?? "";
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(firstTypeId));
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const { configured: driveEnabled } = useDriveStatus();

  const request = useActionMutation(requestVacationAction, {
    invalidate: [qk.vacations.balance(timeOff.staffId), qk.me.vacations(), VACATIONS_ABSENCES_PREFIX, qk.vacations.pending()],
    successToast: "Solicitud enviada",
    onFormError: setError,
  });

  const type = timeOff.types.find((t) => t.id === draft.typeId) ?? null;
  const single = draft.duration !== "dia";
  const to = single ? draft.from : draft.to;
  const rangeValid = isIsoDay(draft.from) && isIsoDay(to) && to >= draft.from;
  const hoursValid = draft.duration !== "horas" || (draft.fromTime !== "" && draft.toTime !== "" && draft.toTime > draft.fromTime);
  const days = rangeValid && hoursValid
    ? countVacationDays({
        from: draft.from,
        to,
        duration: draft.duration,
        ...(draft.duration === "medio_dia" ? { half: draft.half } : {}),
        ...(draft.duration === "horas" ? { fromTime: draft.fromTime, toTime: draft.toTime } : {}),
        workDays: timeOff.workDays,
        hoursPerDay: timeOff.hoursPerDay,
        holidays: timeOff.holidays,
      })
    : 0;
  const impact = impactLine({ type, available: timeOff.balance.available, days });
  const attachment = draftAttachment(draft);
  const typeLabels = Object.fromEntries(timeOff.types.map((t) => [t.id, t.name]));

  function reset() {
    setDraft(emptyDraft(firstTypeId));
    setError(null);
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) reset();
  }

  function pickType(id: string) {
    const next = timeOff.types.find((t) => t.id === id);
    if (!next) return;
    setDraft((d) => ({
      ...d,
      typeId: id,
      // A duration the new type does not allow goes back to the whole day.
      duration: (d.duration === "medio_dia" && !next.allowsHalfDay) || (d.duration === "horas" && !next.allowsHours) ? "dia" : d.duration,
    }));
  }

  async function submit() {
    if (!type) {
      setError(actionErrorText("INVALID"));
      return;
    }
    if (!rangeValid || !hoursValid || days <= 0) {
      setError(
        rangeValid && hoursValid
          ? "Esas fechas no tienen días hábiles: son fin de semana o festivos."
          : actionErrorText("INVALID"),
      );
      return;
    }
    if (draft.link.trim() && !attachment) {
      setError("Pega un enlace válido de Google Drive.");
      return;
    }
    if (type.requiresAttachment && !attachment) {
      setError(actionErrorText("ATTACHMENT_REQUIRED"));
      return;
    }
    setError(null);
    const comment = draft.comment.trim();
    const input: TimeOffRequestInput = {
      absenceTypeId: type.id,
      from: draft.from,
      to,
      duration: draft.duration,
      ...(draft.duration === "medio_dia" ? { half: draft.half } : {}),
      ...(draft.duration === "horas" ? { fromTime: draft.fromTime, toTime: draft.toTime } : {}),
      ...(comment ? { comment } : {}),
      ...(attachment ? { attachment } : {}),
    };
    try {
      await request.mutateAsync(input);
    } catch {
      // The error shows inline (onFormError).
      return;
    }
    setOpen(false);
    reset();
  }

  const durationOptions: { value: VacationDuration; label: string; allowed: boolean }[] = [
    { value: "dia", label: "Día completo", allowed: true },
    { value: "medio_dia", label: "Medio día", allowed: type?.allowsHalfDay ?? false },
    { value: "horas", label: "Por horas", allowed: type?.allowsHours ?? false },
  ];

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)} disabled={timeOff.types.length === 0}>
        <CalendarPlus aria-hidden />
        Solicitar tiempo libre
      </Button>
      <FormSheet
        title="Solicitar tiempo libre"
        description={`Tienes ${formatDays(timeOff.balance.available)} disponibles de vacaciones.`}
        open={open}
        onOpenChange={onOpenChange}
        onSubmit={submit}
        submitLabel="Enviar solicitud"
        pending={request.isPending}
        error={error}
      >
        <div className="flex flex-col gap-4">
          <FormField className="flex flex-col gap-1.5">
            <Label>Tipo</Label>
            <Select
              items={typeLabels}
              value={draft.typeId}
              onValueChange={(v) => {
                if (typeof v === "string") pickType(v);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent aria-label="Tipo">
                {timeOff.types.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="text-sm font-medium">Duración</legend>
            <RadioGroup
              value={draft.duration}
              onValueChange={(v) => {
                if (v === "dia" || v === "medio_dia" || v === "horas") setDraft((d) => ({ ...d, duration: v }));
              }}
              className="flex flex-wrap gap-x-4 gap-y-2"
            >
              {durationOptions
                .filter((o) => o.allowed)
                .map((o) => (
                  <Label key={o.value} className="flex items-center gap-2 font-normal">
                    <RadioGroupItem value={o.value} />
                    {o.label}
                  </Label>
                ))}
            </RadioGroup>
          </fieldset>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField className="flex flex-col gap-1.5">
              <Label>{single ? "Fecha" : "Desde"}</Label>
              <Input
                type="date"
                required
                value={draft.from}
                onChange={(e) => {
                  const from = e.target.value;
                  setDraft((d) => ({ ...d, from, to: d.to && d.to >= from ? d.to : from }));
                }}
              />
            </FormField>
            {single ? null : (
              <FormField className="flex flex-col gap-1.5">
                <Label>Hasta</Label>
                <Input
                  type="date"
                  required
                  min={draft.from || undefined}
                  value={draft.to}
                  onChange={(e) => {
                    const next = e.target.value;
                    setDraft((d) => ({ ...d, to: next }));
                  }}
                />
              </FormField>
            )}
          </div>

          {draft.duration === "medio_dia" ? (
            <fieldset className="flex flex-col gap-1.5">
              <legend className="text-sm font-medium">Parte del día</legend>
              <RadioGroup
                value={draft.half}
                onValueChange={(v) => {
                  if (v === "am" || v === "pm") setDraft((d) => ({ ...d, half: v }));
                }}
                className="flex flex-wrap gap-x-4 gap-y-2"
              >
                <Label className="flex items-center gap-2 font-normal">
                  <RadioGroupItem value="am" />
                  Mañana
                </Label>
                <Label className="flex items-center gap-2 font-normal">
                  <RadioGroupItem value="pm" />
                  Tarde
                </Label>
              </RadioGroup>
            </fieldset>
          ) : null}

          {draft.duration === "horas" ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField className="flex flex-col gap-1.5">
                <Label>De</Label>
                <Input type="time" required value={draft.fromTime} onChange={(e) => setDraft((d) => ({ ...d, fromTime: e.target.value }))} />
              </FormField>
              <FormField className="flex flex-col gap-1.5">
                <Label>A</Label>
                <Input type="time" required value={draft.toTime} onChange={(e) => setDraft((d) => ({ ...d, toTime: e.target.value }))} />
              </FormField>
            </div>
          ) : null}

          {rangeValid ? (
            <div className="flex flex-col gap-1 text-sm" aria-live="polite">
              <p className="text-muted-foreground">
                {days > 0 ? `Cuenta como ${formatDays(days)} (sin fines de semana ni festivos).` : "Esas fechas no tienen días hábiles."}
              </p>
              {impact ? <p className="font-medium">{impact}</p> : null}
            </div>
          ) : null}

          <fieldset className="flex flex-col gap-1.5">
            <legend className="text-sm font-medium">
              {type?.requiresAttachment ? "Comprobante (obligatorio)" : "Comprobante (opcional)"}
            </legend>
            {draft.link.trim() ? (
              <div className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <Paperclip aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{draft.picked?.name ?? draft.link.trim()}</span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Quitar el comprobante"
                  onClick={() => setDraft((d) => ({ ...d, link: "", picked: null }))}
                >
                  <X aria-hidden />
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  type="url"
                  inputMode="url"
                  aria-label="Enlace de Google Drive del comprobante"
                  placeholder="https://drive.google.com/…"
                  value={draft.link}
                  onChange={(e) => setDraft((d) => ({ ...d, link: e.target.value, picked: null }))}
                />
                {driveEnabled ? (
                  <Button type="button" variant="outline" onClick={() => setPickerOpen(true)}>
                    Elegir de Google Drive
                  </Button>
                ) : null}
              </div>
            )}
          </fieldset>

          <FormField className="flex flex-col gap-1.5">
            <Label>Comentario</Label>
            <Textarea
              rows={3}
              maxLength={1000}
              value={draft.comment}
              onChange={(e) => {
                const comment = e.target.value;
                setDraft((d) => ({ ...d, comment }));
              }}
            />
          </FormField>

          <Alert role="note">
            <AlertDescription>{`Quién aprueba: ${approverText(timeOff.approval)}`}</AlertDescription>
          </Alert>
        </div>
      </FormSheet>
      {driveEnabled ? (
        <DrivePickerDialog
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          onPick={(entry) => {
            setDraft((d) => ({ ...d, picked: entry, link: entry.webViewLink }));
            setPickerOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
