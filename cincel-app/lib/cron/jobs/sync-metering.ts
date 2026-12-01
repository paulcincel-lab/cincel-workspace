/**
 * Cron job `sync-metering` (#1187). Hourly (window `sync-metering:<hour>`),
 * imports usage per person, day, feature and model from the billing and
 * metering service into `usage_daily`. Idempotent: the upsert is keyed on
 * `(day, staff_id, feature, model)`, so running it twice duplicates nothing.
 * Does nothing while `METERING_BASE_URL` / `METERING_API_TOKEN` are unset.
 * Once a day (first run after 03:00 local) it reconciles the imported
 * assistant tokens with the local `assistant_messages.metadata.usage` and logs
 * a warning on a large gap; nothing is overwritten.
 */
import { registerJob, type CronJob, type CronJobContext } from "@/lib/cron/registry";
import { localIsoDate } from "@/lib/dashboard/task-trend";
import { isMeteringConfigured } from "@/lib/metering/config";
import { findUsageGaps } from "@/lib/metering/reconcile";
import { USAGE_FEATURES, type MeteringClient, type UsageDailyInput } from "@/lib/metering/types";
import {
  listUsageDaily,
  sumAssistantTokensByDay,
  upsertUsageDaily,
} from "@/lib/repositories/metering-repository";

export const SYNC_METERING_EVERY_MS = 60 * 60_000;
/** Days re-imported on every run, so late corrections of the service land. */
export const SYNC_METERING_WINDOW_DAYS = 3;
export const SYNC_METERING_TIME_ZONE = "America/Mexico_City";
const RECONCILE_FROM_LOCAL_HOUR = 3;

/** Once per hour, and only when the service is configured. */
export function syncMeteringDue(
  now: Date,
  _tz?: string,
  configured: () => boolean = isMeteringConfigured,
): { run: boolean; windowKey?: string } {
  if (!configured()) return { run: false };
  return { run: true, windowKey: `sync-metering:${Math.floor(now.getTime() / SYNC_METERING_EVERY_MS)}` };
}

function isoDay(at: Date): string {
  return at.toISOString().slice(0, 10);
}

/** The inclusive range re-imported at `now`: the last few UTC days. */
export function syncMeteringRange(now: Date): { from: string; to: string } {
  const from = new Date(now.getTime() - (SYNC_METERING_WINDOW_DAYS - 1) * 86_400_000);
  return { from: isoDay(from), to: isoDay(now) };
}

function localHour(at: Date, timeZone: string): number {
  const h = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone }).format(at);
  return Number.parseInt(h, 10);
}

export type SyncMeteringDeps = {
  client?: MeteringClient;
  upsert?: typeof upsertUsageDaily;
  listUsage?: typeof listUsageDaily;
  sumLocal?: typeof sumAssistantTokensByDay;
  configured?: () => boolean;
  timeZone?: string;
  warn?: (message: string) => void;
  /** Alerts admins of the limit thresholds the new numbers crossed (#1191). */
  evaluateLimits?: (now: Date) => Promise<unknown>;
};

async function defaultClient(): Promise<MeteringClient> {
  // Lazy: the client module is server-only and pulls the database.
  const { getMeteringClient } = await import("@/lib/metering/client");
  return getMeteringClient();
}

async function defaultEvaluateLimits(now: Date): Promise<unknown> {
  const { evaluateUsageLimits } = await import("@/lib/metering/limits-server");
  return evaluateUsageLimits(now);
}

async function reconcile(ctx: CronJobContext, deps: SyncMeteringDeps, timeZone: string): Promise<void> {
  const warn = deps.warn ?? ((m: string) => console.warn(m));
  const yesterday = localIsoDate(new Date(ctx.now.getTime() - 86_400_000), timeZone);
  const range = { from: yesterday, to: yesterday };
  const imported = await (deps.listUsage ?? listUsageDaily)({ ...range, feature: "asistente" });
  const byDay = new Map<string, number>();
  for (const r of imported) byDay.set(r.day, (byDay.get(r.day) ?? 0) + r.inputTokens + r.outputTokens);
  const service = [...byDay].map(([day, tokens]) => ({ day, tokens }));
  const local = await (deps.sumLocal ?? sumAssistantTokensByDay)({ ...range, timeZone });
  for (const gap of findUsageGaps(service, local)) {
    warn(JSON.stringify({ event: "metering.reconcile_gap", traceId: ctx.traceId, ...gap }));
  }
}

/** The job body, with injectable dependencies for tests. */
export async function runSyncMetering(ctx: CronJobContext, deps: SyncMeteringDeps = {}): Promise<{ count: number }> {
  if (!(deps.configured ?? isMeteringConfigured)()) return { count: 0 };
  const client = deps.client ?? (await defaultClient());
  const timeZone = deps.timeZone ?? SYNC_METERING_TIME_ZONE;
  const range = syncMeteringRange(ctx.now);

  let rows: Awaited<ReturnType<MeteringClient["getUsage"]>>;
  try {
    rows = await client.getUsage({ ...range, groupBy: ["day", "staff", "feature", "model"] });
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "metering.sync_failed",
        traceId: ctx.traceId,
        error: error instanceof Error ? error.message : undefined,
      }),
    );
    return { count: 0 };
  }

  const features = new Set<string>(USAGE_FEATURES);
  const inputs: UsageDailyInput[] = [];
  for (const r of rows) {
    if (!r.day || !r.staffId || !r.feature || !r.model || !features.has(r.feature)) continue;
    inputs.push({
      day: r.day,
      staffId: r.staffId,
      feature: r.feature,
      model: r.model,
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      costMxn: r.costMxn,
    });
  }
  const saved = await (deps.upsert ?? upsertUsageDaily)(inputs);
  if (!saved.ok) throw new Error(saved.error);

  try {
    await (deps.evaluateLimits ?? defaultEvaluateLimits)(ctx.now);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "metering.limits_failed",
        traceId: ctx.traceId,
        error: error instanceof Error ? error.message : undefined,
      }),
    );
  }

  if (localHour(ctx.now, timeZone) === RECONCILE_FROM_LOCAL_HOUR) {
    try {
      await reconcile(ctx, deps, timeZone);
    } catch (error) {
      console.error(
        JSON.stringify({
          event: "metering.reconcile_failed",
          traceId: ctx.traceId,
          error: error instanceof Error ? error.message : undefined,
        }),
      );
    }
  }
  return { count: inputs.length };
}

export const syncMeteringJob: CronJob = {
  name: "sync-metering",
  due: (now, tz) => syncMeteringDue(now, tz),
  run: (ctx) => runSyncMetering(ctx),
};

registerJob(syncMeteringJob);
