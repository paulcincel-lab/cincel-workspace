/**
 * Environment of the metering client (#1187). Both variables are optional:
 * with either one unset the app boots and works, the client reports "not
 * configured" and the `sync-metering` job does nothing. Read on the server
 * only; the token is never logged.
 */
export type MeteringConfig = { baseUrl: string; token: string };

export function readMeteringConfig(env: Record<string, string | undefined> = process.env): MeteringConfig | null {
  const baseUrl = env.METERING_BASE_URL?.trim().replace(/\/+$/, "");
  const token = env.METERING_API_TOKEN?.trim();
  if (!baseUrl || !token) return null;
  return { baseUrl, token };
}

export function isMeteringConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return readMeteringConfig(env) !== null;
}

/** A service answer stays fresh for 5 minutes. */
export const METERING_CACHE_TTL_MS = 5 * 60_000;
/** Per request timeout, so a slow service never blocks a page render. */
export const METERING_TIMEOUT_MS = 5_000;
