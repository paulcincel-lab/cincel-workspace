/**
 * Bienestar Cincel (D15): the prestaciones catalog of Ajustes › Prestaciones
 * and the prestaciones assigned to each person. Archiving a prestación
 * (`active = false`) keeps its rows; the catalog never hard-deletes.
 */
import { and, asc, eq, inArray, isNull, max } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { benefits, historyEvents, staff, staffBenefits } from "@/lib/db/schema";
import { flowError } from "@/lib/project-flow/errors";
import type { Benefit } from "@/lib/types/talentos-v2";

const UNIQUE_VIOLATION = "23505";

function isUniqueViolation(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; current && depth < 5; depth++) {
    if (typeof current === "object" && (current as { code?: unknown }).code === UNIQUE_VIOLATION) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

type BenefitRow = typeof benefits.$inferSelect;

function toBenefit(row: BenefitRow): Benefit {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    description: row.description,
    active: row.active,
    sortOrder: row.sortOrder,
  };
}

/** The catalog by `sortOrder` then name; `activeOnly` leaves the archived ones out. */
export async function listBenefits(opts: { activeOnly?: boolean } = {}): Promise<Benefit[]> {
  const rows = await db
    .select()
    .from(benefits)
    .where(opts.activeOnly ? eq(benefits.active, true) : undefined)
    .orderBy(asc(benefits.sortOrder), asc(benefits.name));
  return rows.map(toBenefit);
}

/** The active prestaciones of one person, in catalog order. */
export async function listStaffBenefits(staffId: string): Promise<Benefit[]> {
  const rows = await db
    .select({ benefit: benefits })
    .from(staffBenefits)
    .innerJoin(benefits, eq(benefits.id, staffBenefits.benefitId))
    .where(and(eq(staffBenefits.staffId, staffId), eq(benefits.active, true)))
    .orderBy(asc(benefits.sortOrder), asc(benefits.name));
  return rows.map((row) => toBenefit(row.benefit));
}

/** Whether the person exists and is not deleted. */
export async function staffExists(staffId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: staff.id })
    .from(staff)
    .where(and(eq(staff.id, staffId), isNull(staff.deletedAt)))
    .limit(1);
  return Boolean(row);
}

export type BenefitFields = { name: string; icon: string | null; description: string | null };

/** Adds a prestación at the end of the catalog. Errors: NAME_TAKEN. */
export async function createBenefit(input: BenefitFields): Promise<Benefit> {
  try {
    const [last] = await db.select({ value: max(benefits.sortOrder) }).from(benefits);
    const [row] = await db
      .insert(benefits)
      .values({ ...input, sortOrder: (last?.value ?? -1) + 1 })
      .returning();
    return toBenefit(row);
  } catch (err) {
    if (isUniqueViolation(err)) throw flowError("NAME_TAKEN");
    throw err;
  }
}

export type BenefitPatch = Partial<BenefitFields> & { active?: boolean; sortOrder?: number };

/** Edits, archives or reorders a prestación. Errors: NOT_FOUND, NAME_TAKEN. */
export async function updateBenefit(id: string, patch: BenefitPatch): Promise<Benefit> {
  const set: Partial<typeof benefits.$inferInsert> = {};
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.icon !== undefined) set.icon = patch.icon;
  if (patch.description !== undefined) set.description = patch.description;
  if (patch.active !== undefined) set.active = patch.active;
  if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder;
  try {
    if (Object.keys(set).length === 0) {
      const [row] = await db.select().from(benefits).where(eq(benefits.id, id)).limit(1);
      if (!row) throw flowError("NOT_FOUND");
      return toBenefit(row);
    }
    const [row] = await db.update(benefits).set(set).where(eq(benefits.id, id)).returning();
    if (!row) throw flowError("NOT_FOUND");
    return toBenefit(row);
  } catch (err) {
    if (isUniqueViolation(err)) throw flowError("NAME_TAKEN");
    throw err;
  }
}

/**
 * Replaces the prestaciones of a person with `benefitIds` (active prestaciones
 * only; ones the person already has stay even if archived) and logs what was
 * removed and added in the person's history. Errors: NOT_FOUND (person or an unknown prestación),
 * INVALID (an archived prestación the person did not have).
 */
export async function setStaffBenefits(staffId: string, benefitIds: string[], actorId: string): Promise<void> {
  const wanted = [...new Set(benefitIds)];
  await db.transaction(async (tx) => {
    const [person] = await tx
      .select({ id: staff.id })
      .from(staff)
      .where(and(eq(staff.id, staffId), isNull(staff.deletedAt)))
      .limit(1);
    if (!person) throw flowError("NOT_FOUND");

    const known = wanted.length ? await tx.select().from(benefits).where(inArray(benefits.id, wanted)) : [];
    if (known.length !== wanted.length) throw flowError("NOT_FOUND");

    const currentRows = await tx
      .select({ benefit: benefits })
      .from(staffBenefits)
      .innerJoin(benefits, eq(benefits.id, staffBenefits.benefitId))
      .where(eq(staffBenefits.staffId, staffId));
    const currentIds = new Set(currentRows.map((row) => row.benefit.id));
    if (known.some((row) => !row.active && !currentIds.has(row.id))) throw flowError("INVALID", "archived");

    const added = known.filter((row) => !currentIds.has(row.id));
    // Archived prestaciones are not shown or edited per person, so they stay assigned.
    const removed = currentRows.map((row) => row.benefit).filter((row) => row.active && !wanted.includes(row.id));
    if (added.length === 0 && removed.length === 0) return;

    if (removed.length) {
      await tx
        .delete(staffBenefits)
        .where(
          and(
            eq(staffBenefits.staffId, staffId),
            inArray(
              staffBenefits.benefitId,
              removed.map((row) => row.id),
            ),
          ),
        );
    }
    if (added.length) {
      await tx
        .insert(staffBenefits)
        .values(added.map((row) => ({ staffId, benefitId: row.id })))
        .onConflictDoNothing();
    }

    const names = (rows: BenefitRow[]) => rows.map((row) => row.name).join(", ");
    await tx.insert(historyEvents).values({
      entity: "staff",
      entityId: staffId,
      kind: "cambio",
      actorId,
      field: "prestaciones",
      beforeValue: names(removed) || null,
      afterValue: names(added) || null,
    });
  });
}
