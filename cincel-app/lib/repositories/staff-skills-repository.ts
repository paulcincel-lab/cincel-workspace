import "server-only";

import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { foldedText, staffSkills } from "@/lib/db/schema";
import { recordChange } from "@/lib/repositories/history-repository";
import type { PersonaSkill } from "@/lib/types/talentos-v2";

/** Field name of the history events of a habilidad ("Cambió habilidades" in the person's bitácora). */
const SKILL_FIELD = "habilidades";

const SKILL_COLUMNS = { id: staffSkills.id, label: staffSkills.label, sortOrder: staffSkills.sortOrder };

/** The habilidades of a person in display order. */
export async function listStaffSkills(staffId: string): Promise<PersonaSkill[]> {
  return db
    .select(SKILL_COLUMNS)
    .from(staffSkills)
    .where(eq(staffSkills.staffId, staffId))
    .orderBy(asc(staffSkills.sortOrder), asc(staffSkills.createdAt));
}

/** Every label used by the team with how many people use it (the loader folds and ranks them). */
export async function listTeamSkillLabels(): Promise<{ label: string }[]> {
  return db.select({ label: staffSkills.label }).from(staffSkills);
}

/**
 * Adds a habilidad at the end. A label the person already has (same text,
 * case and accents folded) answers DUPLICATE; the unique index backs it.
 */
export async function addStaffSkill(input: { staffId: string; label: string; actorId: string }): Promise<PersonaSkill> {
  const { staffId, label, actorId } = input;
  const dup = await db
    .select({ id: staffSkills.id })
    .from(staffSkills)
    .where(and(eq(staffSkills.staffId, staffId), sql`${foldedText(staffSkills.label)} = ${foldedText(sql`${label}`)}`))
    .limit(1);
  if (dup.length > 0) throw new Error("DUPLICATE: habilidad");
  const [{ next }] = await db
    .select({ next: sql<number>`coalesce(max(${staffSkills.sortOrder}), -1) + 1` })
    .from(staffSkills)
    .where(eq(staffSkills.staffId, staffId));
  const [row] = await db
    .insert(staffSkills)
    .values({ staffId, label, sortOrder: Number(next) })
    .returning(SKILL_COLUMNS);
  await recordChange({ entity: "staff", entityId: staffId, actorId, field: SKILL_FIELD, before: null, after: label });
  return row;
}

/** Removes a habilidad of the person. Answers NOT_FOUND when it is not theirs. */
export async function removeStaffSkill(input: { staffId: string; skillId: string; actorId: string }): Promise<{ skillId: string }> {
  const [row] = await db
    .delete(staffSkills)
    .where(and(eq(staffSkills.id, input.skillId), eq(staffSkills.staffId, input.staffId)))
    .returning({ label: staffSkills.label });
  if (!row) throw new Error("NOT_FOUND: habilidad");
  await recordChange({ entity: "staff", entityId: input.staffId, actorId: input.actorId, field: SKILL_FIELD, before: row.label, after: null });
  return { skillId: input.skillId };
}

/**
 * Sets the order of the person's habilidades: `skillIds` lists them first, in
 * that order; any the list leaves out keep their relative order after it.
 */
export async function reorderStaffSkills(input: { staffId: string; skillIds: string[] }): Promise<{ staffId: string }> {
  const current = await listStaffSkills(input.staffId);
  const known = new Set(current.map((s) => s.id));
  const listed = input.skillIds.filter((id, i) => known.has(id) && input.skillIds.indexOf(id) === i);
  const rest = current.map((s) => s.id).filter((id) => !listed.includes(id));
  const order = [...listed, ...rest];
  await db.transaction(async (tx) => {
    for (const [index, id] of order.entries()) {
      await tx
        .update(staffSkills)
        .set({ sortOrder: index })
        .where(and(eq(staffSkills.id, id), eq(staffSkills.staffId, input.staffId), inArray(staffSkills.id, order)));
    }
  });
  return { staffId: input.staffId };
}
