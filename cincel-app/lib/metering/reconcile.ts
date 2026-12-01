/**
 * Daily reconciliation (#1187): compares the imported `usage_daily` tokens of
 * the assistant with the local `assistant_messages.metadata.usage`. A large
 * gap is only reported (a warning is logged); nothing is overwritten.
 */
export const RECONCILE_MIN_GAP_TOKENS = 1_000;
export const RECONCILE_MAX_GAP_RATIO = 0.2;

export type ReconcileGap = { day: string; serviceTokens: number; localTokens: number; gap: number };

export function findUsageGaps(
  service: Array<{ day: string; tokens: number }>,
  local: Array<{ day: string; tokens: number }>,
): ReconcileGap[] {
  const days = new Set([...service.map((r) => r.day), ...local.map((r) => r.day)]);
  const s = new Map(service.map((r) => [r.day, r.tokens]));
  const l = new Map(local.map((r) => [r.day, r.tokens]));
  const gaps: ReconcileGap[] = [];
  for (const day of [...days].sort()) {
    const serviceTokens = s.get(day) ?? 0;
    const localTokens = l.get(day) ?? 0;
    const gap = Math.abs(serviceTokens - localTokens);
    const base = Math.max(serviceTokens, localTokens);
    if (gap >= RECONCILE_MIN_GAP_TOKENS && gap / base > RECONCILE_MAX_GAP_RATIO) {
      gaps.push({ day, serviceTokens, localTokens, gap });
    }
  }
  return gaps;
}
