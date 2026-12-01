/**
 * Inputs of the Ajustes › Vacaciones actions (#1192). Plain module (a
 * `"use server"` file cannot export schemas), client-safe.
 */
import { z } from "zod";

import { isIsoDate } from "@/lib/vacations/holidays";
import { VacationPolicySchema } from "@/lib/vacations/policy";

const IsoDate = z.string().refine(isIsoDate, "INVALID: date");

/** The policy must have contiguous seniority rows from year 1 and only the last row open-ended. */
export const SaveVacationPolicyInputSchema = VacationPolicySchema.superRefine((policy, ctx) => {
  const rows = [...policy.seniorityTable].sort((a, b) => a.fromYear - b.fromYear);
  let expected = 1;
  rows.forEach((row, index) => {
    const last = index === rows.length - 1;
    if (row.fromYear !== expected || (row.toYear !== null && row.toYear < row.fromYear) || (row.toYear === null && !last)) {
      ctx.addIssue({ code: "custom", path: ["seniorityTable", index], message: "INVALID: seniorityTable" });
    }
    expected = (row.toYear ?? row.fromYear) + 1;
  });
});

export const AbsenceTypeInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  paid: z.boolean(),
  deductsVacation: z.boolean(),
  requiresAttachment: z.boolean(),
  allowsHalfDay: z.boolean(),
  allowsHours: z.boolean(),
  active: z.boolean(),
});

export const UpdateAbsenceTypeInputSchema = z.object({ id: z.uuid(), patch: AbsenceTypeInputSchema.partial() });

export const HolidayInputSchema = z.object({
  date: IsoDate,
  name: z.string().trim().min(1).max(120),
  halfDay: z.boolean().default(false),
});

export const HolidayYearSchema = z.object({ year: z.number().int().min(2000).max(2100) });

export const ImportHolidaysInputSchema = z.object({ text: z.string().max(100_000) });

export const AdjustBalanceSchema = z.object({
  staffId: z.uuid(),
  days: z
    .number()
    .min(-366)
    .max(366)
    .refine((n) => n !== 0, "INVALID: days"),
  reason: z.string().trim().min(3).max(500),
});
