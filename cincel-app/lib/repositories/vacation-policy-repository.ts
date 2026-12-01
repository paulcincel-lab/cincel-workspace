/** `app_settings('vacation_policy')` and the people of the Saldos table (#1192). */
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { absenceTypes, appSettings, holidays, staff, staffProfiles } from "@/lib/db/schema";
import type { OwnerDb } from "@/lib/repositories/owner-scoped";
import { staffFullName } from "@/lib/repositories/vacations-repository";
import type { Holiday, VacationPolicy } from "@/lib/types/vacations-v2";
import { DEFAULT_VACATION_POLICY, StoredVacationPolicySchema, VACATION_POLICY_SETTING_KEY } from "@/lib/vacations/policy";

/** The stored policy, or the default (LFT table) when missing or unreadable. */
export async function getVacationPolicy(executor: OwnerDb = db): Promise<VacationPolicy> {
  const [row] = await executor
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, VACATION_POLICY_SETTING_KEY));
  if (!row) return DEFAULT_VACATION_POLICY;
  try {
    const parsed = StoredVacationPolicySchema.safeParse(JSON.parse(row.value));
    return parsed.success ? parsed.data.data : DEFAULT_VACATION_POLICY;
  } catch {
    return DEFAULT_VACATION_POLICY;
  }
}

export async function saveVacationPolicy(policy: VacationPolicy, executor: OwnerDb = db): Promise<void> {
  const value = JSON.stringify({ version: 1, data: policy });
  await executor
    .insert(appSettings)
    .values({ key: VACATION_POLICY_SETTING_KEY, value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

export type BalancePerson = {
  staffId: string;
  name: string;
  /** ISO date the person started; `staff.created_at` until the staff table has a start date. */
  startDate: string;
  /** `staff_profiles.vacation_days`, the per-person override that stays. */
  overrideDays: number | null;
};

/** Active staff for the Saldos table, by name. */
export async function listBalancePeople(executor: OwnerDb = db): Promise<BalancePerson[]> {
  const rows = await executor
    .select({
      id: staff.id,
      name: staff.name,
      lastName: staff.lastName,
      createdAt: staff.createdAt,
      overrideDays: staffProfiles.vacationDays,
    })
    .from(staff)
    .leftJoin(staffProfiles, eq(staffProfiles.staffId, staff.id))
    .where(and(eq(staff.active, true), isNull(staff.deletedAt)))
    .orderBy(asc(staff.name), asc(staff.lastName));
  return rows.map((row) => ({
    staffId: row.id,
    name: staffFullName(row),
    startDate: row.createdAt.toISOString().slice(0, 10),
    overrideDays: row.overrideDays ?? null,
  }));
}

/** The next free `sortOrder` of the absence types (last + 1). */
export async function nextAbsenceTypeOrder(executor: OwnerDb = db): Promise<number> {
  const [row] = await executor.select({ max: sql<number>`coalesce(max(${absenceTypes.sortOrder}), 0)::int` }).from(absenceTypes);
  return (row?.max ?? 0) + 1;
}

/** Every absence type key, to build a unique key for a new type. */
export async function listAbsenceTypeKeys(executor: OwnerDb = db): Promise<string[]> {
  const rows = await executor.select({ key: absenceTypes.key }).from(absenceTypes);
  return rows.map((row) => row.key);
}

export async function getHoliday(id: string, executor: OwnerDb = db): Promise<Holiday | null> {
  const [row] = await executor.select().from(holidays).where(eq(holidays.id, id)).limit(1);
  return row ? { id: row.id, date: row.date, name: row.name, kind: row.kind, halfDay: row.halfDay } : null;
}

/** Dates of `kind` already stored among `dates`, to tell new holidays from updated ones. */
export async function existingHolidayDates(kind: Holiday["kind"], dates: string[], executor: OwnerDb = db): Promise<Set<string>> {
  if (dates.length === 0) return new Set();
  const rows = await executor
    .select({ date: holidays.date })
    .from(holidays)
    .where(and(eq(holidays.kind, kind), inArray(holidays.date, dates)));
  return new Set(rows.map((row) => row.date));
}
