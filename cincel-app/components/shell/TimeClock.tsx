"use client";

import { useQuery } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { IMPLEMENTED } from "@/lib/actions/time-tracking-actions.flags";
import { cachedDateTimeFormat } from "@/lib/dates/zoned-formatters";
import { actionErrorCode } from "@/lib/errors";
import { meTodayOptions, ME_TODAY_REFETCH_MS } from "@/lib/query/options/me";
import { workLocationPickerOptions } from "@/lib/query/options/work-location";
import { mutationErrorText } from "@/lib/query/mutation";
import { formatDayMonthYear, formatHours } from "@/lib/time-tracking/horario-copy";
import { localDate, TIME_TRACKING_TIME_ZONE } from "@/lib/time-tracking/local-time";
import { startNeedsPicker } from "@/lib/time-tracking/work-location-draft";
import type { WorkLocationChoice } from "@/lib/types/work-location";
import { cn } from "@/lib/utils";
import type { TodayStatus } from "@/lib/types/redesign";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { Card, CardContent } from "@/components/ui/shadcn/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/shadcn/popover";
import { Progress } from "@/components/ui/shadcn/progress";

import { useClockMutation, workedSecondsAt, type ClockAction } from "./use-clock-mutation";
import { WorkLocationDialog } from "./WorkLocationDialog";

export { workedSecondsAt } from "./use-clock-mutation";

/**
 * Sidebar time clock (redesign FE §3.13, §16): state pill, live time, progress
 * and the buttons per state, all from one `TodayStatus`. The `compact` variant
 * is the mobile top-bar pill that opens a popover with the same controls.
 *
 * The status is `useQuery(qk.me.today())` (hydrated by the `(staff)` layout,
 * refetched every 5 min and on window focus by the query itself), so the
 * sidebar card and the mobile pill share one cache entry and one poll. The
 * clock buttons write the result into that entry (`useClockMutation`).
 */
export type TimeClockProps = { variant?: "card" | "compact" };

/** Every action the clock calls; the clock stays hidden until all of them are real. */
export function timeClockReady(): boolean {
  return (
    IMPLEMENTED.fetchMyTodayAction &&
    IMPLEMENTED.clockInAction &&
    IMPLEMENTED.pauseWorkAction &&
    IMPLEMENTED.resumeWorkAction &&
    IMPLEMENTED.clockOutAction
  );
}

/** How often `me.today` re-reads `TodayStatus` while mounted (FE §6). */
export const TIME_CLOCK_RESYNC_MS = ME_TODAY_REFETCH_MS;

type ClockState = TodayStatus["state"];
type BadgeVariant = "success" | "warning" | "secondary" | "default";

const STATE_LABEL: Record<ClockState, string> = {
  on: "En curso",
  pausa: "En pausa",
  off: "Sin iniciar",
  done: "Cerrada",
};

/** Pill tones (FE §3.13): success / warning / muted / primary, as plain Badge variants. */
const STATE_BADGE: Record<ClockState, BadgeVariant> = {
  on: "success",
  pausa: "warning",
  off: "secondary",
  done: "default",
};

/** Progress fill per state (frame `Sidebar`: green while the day runs). */
const STATE_PROGRESS: Record<ClockState, string | undefined> = {
  on: "bg-success",
  pausa: "bg-warning",
  off: undefined,
  done: undefined,
};

/** `HH:MM:SS` for a number of seconds. */
export function formatClockTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return [hh, mm, ss].map((n) => String(n).padStart(2, "0")).join(":");
}

const ENTRY_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  hour: "numeric",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: TIME_TRACKING_TIME_ZONE,
};

/** "9:02" in the org time zone. */
export function formatEntryTime(iso: string): string {
  const parts = cachedDateTimeFormat("es-MX", ENTRY_TIME_OPTIONS).formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "0";
  // Some ICU builds pad h23 hours to two digits; the spec shows "9:02".
  return `${Number(part("hour"))}:${part("minute").padStart(2, "0")}`;
}

/** Today's local date (`YYYY-MM-DD`) in the org time zone. */
export function localToday(now: Date = new Date()): string {
  return localDate(now);
}

/** "4 ene 2027" for a `YYYY-MM-DD` date (frame `Sidebar`, same copy as the login prompt). */
export function formatRequiredFrom(date: string): string {
  return formatDayMonthYear(date);
}

/** "3 h 12 min" (or "45 min") for a number of seconds. */
export function formatHoursMinutes(totalSeconds: number): string {
  const minutes = Math.max(0, Math.floor(totalSeconds / 60));
  const hh = Math.floor(minutes / 60);
  const mm = minutes % 60;
  return hh > 0 ? `${hh} h ${mm} min` : `${mm} min`;
}

/** Pausa / Salida / Registrar entrada as in frame `Sidebar` (32 px, 12.5 px text). */
const CLOCK_BUTTON = "h-8 flex-1 rounded-[9px] text-[12.5px]";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}

function readReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, readReducedMotion, () => false);
}

type ElapsedTimeProps = {
  status: TodayStatus;
  /** When `status` was last written to the cache (`dataUpdatedAt`). */
  syncedAt: number;
  /** `full`: timer plus progress bar. `short`: `HH:MM` only (mobile pill). */
  variant?: "full" | "short";
  /** Work location label: shows "En jornada · {label} · 3 h 12 min" under the timer. */
  locationLabel?: string | null;
};

/** True while the tab is visible (always true without a document). */
function tabVisible(): boolean {
  return typeof document === "undefined" || !document.hidden;
}

/**
 * The ticking leaf of the clock: owns the once-per-second state, so only this
 * component re-renders on a tick. The tick stops while the tab is hidden and
 * catches up at once when it shows again.
 */
export function ElapsedTime({ status, syncedAt, variant = "full", locationLabel = null }: ElapsedTimeProps) {
  // Null until the first tick: the first render counts from the sync instant, as the server did.
  const [tickedAt, setTickedAt] = useState<number | null>(null);
  const reducedMotion = useReducedMotion();
  const running = status.state === "on";

  useEffect(() => {
    if (!running) return;
    let id: number | undefined;
    const tick = () => setTickedAt(Date.now());
    const stop = () => {
      if (id !== undefined) window.clearInterval(id);
      id = undefined;
    };
    const start = () => {
      stop();
      if (!tabVisible()) return;
      tick();
      id = window.setInterval(tick, 1000);
    };
    const onVisibility = () => (tabVisible() ? start() : stop());
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [running]);

  const now = Math.max(tickedAt ?? 0, syncedAt);
  const worked = workedSecondsAt({ status, syncedAt }, now);
  const time = formatClockTime(worked);

  if (variant === "short") {
    return (
      <span aria-hidden="true" className="font-mono tabular-nums">
        {time.slice(0, 5)}
      </span>
    );
  }

  const target = Math.max(1, status.hoursPerDay * 3600);
  const percent = Math.min(100, Math.round((worked / target) * 100));
  return (
    <>
      <div
        role="timer"
        aria-live="off"
        aria-label="Tiempo trabajado hoy"
        className="font-mono text-2xl font-medium tracking-[-0.02em] tabular-nums"
      >
        {time}
      </div>
      {locationLabel ? (
        <p className="text-xs text-muted-foreground" data-testid="clock-location">
          En jornada · {locationLabel} · {formatHoursMinutes(worked)}
        </p>
      ) : null}
      <Progress
        value={percent}
        aria-label="Avance de la jornada"
        trackClassName="h-1.5"
        indicatorClassName={cn("rounded-full", STATE_PROGRESS[status.state], reducedMotion && "transition-none")}
      />
    </>
  );
}

export function TimeClock({ variant = "card" }: TimeClockProps) {
  const ready = timeClockReady();
  const { data: status, dataUpdatedAt } = useQuery({ ...meTodayOptions(), enabled: ready });
  const [announcement, setAnnouncement] = useState("");
  const clock = useClockMutation({ source: "sidebar", optimistic: true });
  const pending = clock.isPending;
  const state = status?.state;
  // "¿Dónde trabajas hoy?" (#1193): the places only load when the policy asks or the person can change them.
  const locationOn = ready && IMPLEMENTED.fetchWorkLocationPickerAction === true && IMPLEMENTED.changeLocationAction === true;
  const asks = status?.locationAsk !== undefined && status.locationAsk !== "nunca";
  const canChange = status?.allowChangeLocation === true && (state === "on" || state === "pausa");
  const picker = useQuery({ ...workLocationPickerOptions(), enabled: locationOn && (asks || canChange) });
  const [locationDialog, setLocationDialog] = useState<"start" | "change" | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);


  function run(action: ClockAction) {
    if (pending) return;
    clock.mutate(action, {
      onSuccess: (result) => {
        const done = Date.now();
        const time = formatEntryTime(new Date(done).toISOString());
        if (action === "clockIn") {
          const entry = result.startedAt ? formatEntryTime(result.startedAt) : time;
          setAnnouncement(`Entrada registrada a las ${entry}`);
          toast.success(`Entrada registrada ${entry}`);
        } else if (action === "pause") {
          setAnnouncement(`Jornada en pausa a las ${time}`);
        } else if (action === "resume") {
          setAnnouncement(`Jornada reanudada a las ${time}`);
        } else {
          setAnnouncement(`Salida registrada a las ${time}`);
        }
      },
      onError: (err) => {
        // ALREADY_ON means the server is ahead of this tab: `me.today` refetches quietly, no toast.
        if (actionErrorCode(err) !== "ALREADY_ON") toast.error(mutationErrorText(err));
      },
    });
  }

  function startClockIn() {
    if (locationOn && startNeedsPicker(status?.locationAsk, picker.data)) {
      setLocationError(null);
      setLocationDialog("start");
      return;
    }
    run("clockIn");
  }

  async function confirmLocation(choice: WorkLocationChoice) {
    const kind = locationDialog;
    if (!kind) return;
    setLocationError(null);
    try {
      const result = await clock.mutateAsync(
        kind === "start" ? { action: "clockIn", location: choice } : { action: "changeLocation", location: choice },
      );
      setLocationDialog(null);
      const done = Date.now();
      if (kind === "start") {
        const entry = result.startedAt ? formatEntryTime(result.startedAt) : formatEntryTime(new Date(done).toISOString());
        setAnnouncement(`Entrada registrada a las ${entry}`);
        toast.success(`Entrada registrada ${entry}`);
      } else {
        setAnnouncement(`Ubicación cambiada a ${result.location?.label ?? "la nueva ubicación"}`);
      }
    } catch (err) {
      // ALREADY_ON: the server is ahead of this tab; me.today refetches quietly.
      if (actionErrorCode(err) === "ALREADY_ON") setLocationDialog(null);
      else setLocationError(mutationErrorText(err));
    }
  }

  if (!ready || !status || !status.enabled) return null;

  // Set whenever `status` is (hydration and `setQueryData` both stamp it).
  const syncedAt = dataUpdatedAt;
  const subLine = [
    `de ${formatHours(status.hoursPerDay)}`,
    status.startedAt ? `entrada ${formatEntryTime(status.startedAt)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const optionalUntil =
    status.requiredFrom && localToday(new Date()) < status.requiredFrom
      ? `Opcional hasta el ${formatRequiredFrom(status.requiredFrom)}`
      : null;
  const idle = status.state === "off" || status.state === "done";

  // Outside the body: the compact popover closes when focus moves into the dialog.
  const locationDialogNode = (
    <WorkLocationDialog
      open={locationDialog !== null}
      onOpenChange={(open) => {
        if (!open) setLocationDialog(null);
      }}
      title={locationDialog === "change" ? "Cambiar ubicación" : "¿Dónde trabajas hoy?"}
      description={
        locationDialog === "change"
          ? "Cerramos tu ubicación actual y empezamos la nueva a esta hora."
          : "Elige dónde trabajas para registrar tu entrada."
      }
      confirmLabel={locationDialog === "change" ? "Cambiar ubicación" : "Registrar entrada"}
      data={picker.data}
      start={locationDialog === "change" ? null : "remembered"}
      pending={pending}
      error={locationError}
      onConfirm={confirmLocation}
    />
  );

  const body = (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1.5 text-muted-foreground">
        <Clock aria-hidden="true" className="size-3.5" strokeWidth={2} />
        <span className="flex-1 text-xs font-medium">Jornada</span>
        <Badge variant={STATE_BADGE[status.state]} className="gap-[5px] px-2 text-[11px]">
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
          {STATE_LABEL[status.state]}
        </Badge>
      </div>
      <ElapsedTime
        status={status}
        syncedAt={syncedAt}
        locationLabel={locationOn && status.location && !idle ? status.location.label : null}
      />
      <p className="text-[11.5px] text-muted-foreground">{subLine}</p>
      <div className="flex gap-1.5">
        {idle ? (
          <Button className={CLOCK_BUTTON} disabled={pending} onClick={startClockIn}>
            Registrar entrada
          </Button>
        ) : (
          <>
            {status.state === "on" ? (
              <Button variant="outline" className={CLOCK_BUTTON} disabled={pending} onClick={() => run("pause")}>
                Pausa
              </Button>
            ) : (
              <Button className={CLOCK_BUTTON} disabled={pending} onClick={() => run("resume")}>
                Reanudar
              </Button>
            )}
            <Button
              variant={status.state === "on" ? "default" : "outline"}
              // While the day runs, Salida is the dark button of frame `Sidebar`.
              className={cn(
                CLOCK_BUTTON,
                status.state === "on" && "bg-foreground text-background hover:bg-foreground/80",
              )}
              disabled={pending}
              onClick={() => run("clockOut")}
            >
              Salida
            </Button>
          </>
        )}
      </div>
      {locationOn && canChange ? (
        <Button
          variant="outline"
          className={CLOCK_BUTTON}
          disabled={pending}
          onClick={() => {
            setLocationError(null);
            setLocationDialog("change");
          }}
        >
          Cambiar ubicación
        </Button>
      ) : null}
      {optionalUntil ? <p className="text-[11px] text-muted-foreground">{optionalUntil}</p> : null}
      <span role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </div>
  );

  if (variant === "compact") {
    return (
      <>
        <Popover>
          <PopoverTrigger
            render={<Button variant="outline" className="min-h-11 gap-2 rounded-full" />}
            aria-label={`Jornada: ${STATE_LABEL[status.state]}`}
          >
            <Clock aria-hidden="true" className="size-4" strokeWidth={1.8} />
            <ElapsedTime status={status} syncedAt={syncedAt} variant="short" />
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 p-4" aria-label="Jornada">
            {body}
          </PopoverContent>
        </Popover>
        {locationDialogNode}
      </>
    );
  }

  return (
    <>
      <Card
        size="sm"
        role="region"
        aria-label="Jornada"
        data-state={status.state}
        className="rounded-[14px] shadow-xs data-[state=on]:ring-success/40"
      >
        <CardContent>{body}</CardContent>
      </Card>
      {locationDialogNode}
    </>
  );
}
