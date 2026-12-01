/**
 * Mi consumo (#1190): the shape of the page and the pure builder that turns
 * the signed-in person's `usage_daily` rows into it. Plain module, client-safe.
 * Cost fields are only filled when the policy's `detail` is `tokens_y_costo`;
 * the loader strips them otherwise, never a component.
 */
import type { UsageFeature, UsageVisibilityDetail } from "@/lib/metering/types";

export type MiConsumoDay = { day: string; tokens: number; costMxn: number | null };
export type MiConsumoFeature = { feature: UsageFeature; tokens: number; costMxn: number | null };

export type MiConsumoData = {
  period: { from: string; to: string };
  detail: UsageVisibilityDetail;
  totalTokens: number;
  /** Null unless the policy shows the estimated cost. */
  totalCostMxn: number | null;
  /** The person's monthly limit; null when the policy hides it or none is set. */
  limitTokens: number | null;
  /** 0 and up; null without a visible limit. */
  usedPct: number | null;
  /** Assistant conversations that had activity this month. */
  conversations: number;
  /** Every day of the period, zero-filled. */
  byDay: MiConsumoDay[];
  byFeature: MiConsumoFeature[];
  /** ISO timestamp of the last import of the person's usage; null when there is none. */
  updatedAt: string | null;
};

export type MiConsumoRow = {
  day: string;
  feature: UsageFeature;
  inputTokens: number;
  outputTokens: number;
  costMxn: number;
};

/** First and last day of the month of an ISO date. */
export function monthPeriod(date: string): { from: string; to: string } {
  const [y, m] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, "0")}` };
}

function daysOf(period: { from: string; to: string }): string[] {
  const out: string[] = [];
  const end = Date.parse(`${period.to}T00:00:00Z`);
  for (let t = Date.parse(`${period.from}T00:00:00Z`); t <= end; t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

export function buildMiConsumo(input: {
  period: { from: string; to: string };
  rows: readonly MiConsumoRow[];
  detail: UsageVisibilityDetail;
  limitTokens: number | null;
  showLimit: boolean;
  conversations: number;
  updatedAt: string | null;
}): MiConsumoData {
  const showCost = input.detail === "tokens_y_costo";
  const dayTotals = new Map<string, { tokens: number; cost: number }>();
  const featureTotals = new Map<UsageFeature, { tokens: number; cost: number }>();
  let totalTokens = 0;
  let totalCost = 0;
  for (const r of input.rows) {
    const tokens = r.inputTokens + r.outputTokens;
    totalTokens += tokens;
    totalCost += r.costMxn;
    const d = dayTotals.get(r.day) ?? { tokens: 0, cost: 0 };
    d.tokens += tokens;
    d.cost += r.costMxn;
    dayTotals.set(r.day, d);
    const f = featureTotals.get(r.feature) ?? { tokens: 0, cost: 0 };
    f.tokens += tokens;
    f.cost += r.costMxn;
    featureTotals.set(r.feature, f);
  }
  const limit = input.showLimit ? input.limitTokens : null;
  return {
    period: input.period,
    detail: input.detail,
    totalTokens,
    totalCostMxn: showCost ? totalCost : null,
    limitTokens: limit,
    usedPct: limit ? Math.round((totalTokens / limit) * 1000) / 10 : null,
    conversations: input.conversations,
    byDay: daysOf(input.period).map((day) => {
      const d = dayTotals.get(day);
      return { day, tokens: d?.tokens ?? 0, costMxn: showCost ? (d?.cost ?? 0) : null };
    }),
    byFeature: [...featureTotals.entries()]
      .map(([feature, v]) => ({ feature, tokens: v.tokens, costMxn: showCost ? v.cost : null }))
      .sort((a, b) => b.tokens - a.tokens),
    updatedAt: input.updatedAt,
  };
}
