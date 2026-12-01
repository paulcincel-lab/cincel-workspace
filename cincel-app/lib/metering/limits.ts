/**
 * Threshold math of the monthly token limits (#1191). Pure and client-safe:
 * the server evaluation lives in `limits-server.ts`.
 */
import type { UsageLimit, UsageVsLimit } from "@/lib/metering/types";

/** The message the chat route answers with when `stop_on_limit` is on and the limit is reached. */
export const USAGE_LIMIT_REACHED_MESSAGE = "Se alcanzó el límite mensual del asistente. Habla con administración.";

/** Time zone of "the month" (the org's wall clock). */
export const USAGE_LIMIT_TIME_ZONE = "America/Mexico_City";

/** `YYYY-MM` of an instant in `timeZone`. */
export function usageMonthOf(now: Date, timeZone: string = USAGE_LIMIT_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}`;
}

/** First and last day (`YYYY-MM-DD`) of a `YYYY-MM` month. */
export function usageMonthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

/** Percent of the limit used, rounded down to a whole number; 0 for a limit that is not positive. */
export function usedPercent(usedTokens: number, limitTokens: number): number {
  if (!(limitTokens > 0) || !(usedTokens > 0)) return 0;
  return Math.floor((usedTokens / limitTokens) * 100);
}

/** The thresholds (ascending, unique) that `usedTokens` has reached. */
export function crossedThresholds(usedTokens: number, limitTokens: number, alertAt: readonly number[]): number[] {
  const pct = usedPercent(usedTokens, limitTokens);
  return [...new Set(alertAt)].filter((t) => t > 0 && pct >= t).sort((a, b) => a - b);
}

/** The thresholds crossed and not notified yet this month: each fires once. */
export function pendingThresholds(
  usedTokens: number,
  limitTokens: number,
  alertAt: readonly number[],
  alreadyNotified: readonly number[],
): number[] {
  const done = new Set(alreadyNotified);
  return crossedThresholds(usedTokens, limitTokens, alertAt).filter((t) => !done.has(t));
}

/** Whether the limit is reached (100 % of it). */
export function isLimitReached(usedTokens: number, limitTokens: number): boolean {
  return limitTokens > 0 && usedTokens >= limitTokens;
}

/** Tokens of a month: what was synced, plus the local assistant tokens the sync has not reported yet. */
export function effectiveUsedTokens(input: { synced: number; syncedAssistant: number; localAssistant: number }): number {
  return input.synced + Math.max(0, input.localAssistant - input.syncedAssistant);
}

/** Usage against a limit, for the Alertas card and Mi consumo. */
export function usageVsLimit(input: {
  month: string;
  staffId: string | null;
  usedTokens: number;
  limit: Pick<UsageLimit, "monthlyTokens"> | null;
  notifiedAt?: number[];
}): UsageVsLimit {
  const limitTokens = input.limit?.monthlyTokens ?? null;
  return {
    month: input.month,
    staffId: input.staffId,
    usedTokens: input.usedTokens,
    limitTokens,
    usedPct: limitTokens === null ? null : usedPercent(input.usedTokens, limitTokens),
    notifiedAt: input.notifiedAt ?? [],
  };
}

/** Title and body of a threshold notification. */
export function thresholdNotificationText(input: {
  threshold: number;
  scopeName: string | null;
  usedTokens: number;
  limitTokens: number;
}): { title: string; body: string } {
  const who = input.scopeName ? `de ${input.scopeName}` : "del espacio de trabajo";
  const reached = input.threshold >= 100;
  const nf = new Intl.NumberFormat("es-MX");
  return {
    title: reached ? `Se alcanzó el límite mensual de tokens ${who}` : `El consumo ${who} llegó al ${input.threshold} % del límite mensual`,
    body: `${nf.format(input.usedTokens)} de ${nf.format(input.limitTokens)} tokens este mes.`,
  };
}
