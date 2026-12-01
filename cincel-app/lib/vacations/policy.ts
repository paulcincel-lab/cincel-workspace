/**
 * `app_settings('vacation_policy')` (#1192): the LFT table, extra days,
 * period, carry-over and approval rules, as zod-validated JSON
 * (`{ version: 1, data }` like the other settings). Plain module, client-safe.
 */
import { z } from "zod";

import type { SeniorityRow, VacationPolicy } from "@/lib/types/vacations-v2";
import { versionedSetting } from "@/lib/validation/redesign";

export const VACATION_POLICY_SETTING_KEY = "vacation_policy";

/** The 2023 Ley Federal del Trabajo table: 12, 14, 16, 18, 20 for years 1 to 5, 22 for 6 to 10, then +2 every 5 years. */
export const LFT_SENIORITY_TABLE: readonly SeniorityRow[] = [
  { fromYear: 1, toYear: 1, days: 12 },
  { fromYear: 2, toYear: 2, days: 14 },
  { fromYear: 3, toYear: 3, days: 16 },
  { fromYear: 4, toYear: 4, days: 18 },
  { fromYear: 5, toYear: 5, days: 20 },
  { fromYear: 6, toYear: 10, days: 22 },
  { fromYear: 11, toYear: 15, days: 24 },
  { fromYear: 16, toYear: 20, days: 26 },
  { fromYear: 21, toYear: 25, days: 28 },
  { fromYear: 26, toYear: 30, days: 30 },
  { fromYear: 31, toYear: null, days: 32 },
];

export const SeniorityRowSchema = z.object({
  fromYear: z.number().int().min(1),
  toYear: z.number().int().min(1).nullable(),
  days: z.number().min(0).max(366),
});

export const VacationPolicySchema = z.object({
  seniorityTable: z.array(SeniorityRowSchema).min(1),
  extraDays: z.number().min(0).max(100),
  period: z.enum(["aniversario", "anio_calendario"]),
  carryOver: z.object({ maxDays: z.number().min(0).max(366), expireAfterMonths: z.number().int().min(0).max(60) }),
  approval: z.object({
    approver: z.enum(["lider_directo", "direccion", "permiso"]),
    secondLevelAboveDays: z.number().min(0).nullable(),
    minNoticeDays: z.number().int().min(0).max(365),
    maxAreaOut: z.number().int().min(1).nullable(),
  }),
});

export const StoredVacationPolicySchema = versionedSetting(VacationPolicySchema);

/** The policy while nothing is stored: LFT table, no extras, by anniversary, no carry-over, a single approval level. */
export const DEFAULT_VACATION_POLICY: VacationPolicy = {
  seniorityTable: LFT_SENIORITY_TABLE.map((row) => ({ ...row })),
  extraDays: 0,
  period: "aniversario",
  carryOver: { maxDays: 0, expireAfterMonths: 0 },
  approval: { approver: "permiso", secondLevelAboveDays: null, minNoticeDays: 0, maxAreaOut: null },
};
