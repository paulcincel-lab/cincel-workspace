/**
 * Everything about the billing and metering service's wire format lives here
 * (#1187): HTTP paths, query parameters, how a person is identified and how
 * answers are normalized into the Cincel contracts. The service's API is not
 * defined yet: when it is, only this file changes.
 *
 * To confirm with the service: the paths below, the auth header, the stable
 * person key (proposal: the staff email) and the answer shapes.
 */
import { z } from "zod";

import { BillingSummarySchema, InvoicePageSchema } from "@/lib/metering/schemas";
import { USAGE_FEATURES } from "@/lib/metering/types";
import type { UsageGroupBy, UsageRow } from "@/lib/metering/types";

export const METERING_PATHS = {
  billingSummary: "/v1/billing/summary",
  invoices: "/v1/billing/invoices",
  usage: "/v1/usage",
} as const;

export function authHeaders(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}`, accept: "application/json" };
}

/** The stable key the service uses for a person: the staff email, lower-cased. */
export function staffKeyOf(email: string): string {
  return email.trim().toLowerCase();
}

export function billingSummaryQuery(period: { from: string; to: string }): URLSearchParams {
  return new URLSearchParams({ from: period.from, to: period.to });
}

export function invoicesQuery(input: { limit: number; cursor?: string }): URLSearchParams {
  const q = new URLSearchParams({ limit: String(input.limit) });
  if (input.cursor) q.set("cursor", input.cursor);
  return q;
}

export function usageQuery(input: { from: string; to: string; groupBy: UsageGroupBy[] }): URLSearchParams {
  const q = new URLSearchParams({ from: input.from, to: input.to });
  if (input.groupBy.length) q.set("group_by", input.groupBy.join(","));
  return q;
}

/** Answers that already match the Cincel contracts. */
export const parseBillingSummary = (raw: unknown) => BillingSummarySchema.parse(raw);
export const parseInvoicePage = (raw: unknown) => InvoicePageSchema.parse(raw);

const RawUsageRowSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  staff: z.string().nullable().optional(),
  feature: z.enum(USAGE_FEATURES).nullable().optional(),
  model: z.string().nullable().optional(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  costMxn: z.number().nonnegative(),
});
const RawUsageSchema = z.object({ rows: z.array(RawUsageRowSchema) });

/**
 * Normalizes a usage answer. `staffIdByKey` maps the service's person key to
 * `staff.id`; a row of a person Cincel doesn't know keeps `staffId` null when
 * the answer is grouped by staff and is dropped (`unmapped`) so it can never
 * be attributed to someone else.
 */
export function parseUsageRows(
  raw: unknown,
  staffIdByKey: (key: string) => string | null,
): { rows: UsageRow[]; unmapped: number } {
  const parsed = RawUsageSchema.parse(raw);
  const rows: UsageRow[] = [];
  let unmapped = 0;
  for (const r of parsed.rows) {
    let staffId: string | null = null;
    if (r.staff) {
      staffId = staffIdByKey(r.staff);
      if (!staffId) {
        unmapped++;
        continue;
      }
    }
    rows.push({
      day: r.day ?? null,
      staffId,
      feature: r.feature ?? null,
      model: r.model ?? null,
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      costMxn: r.costMxn,
    });
  }
  return { rows, unmapped };
}
