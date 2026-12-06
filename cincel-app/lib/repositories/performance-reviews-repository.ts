import { and, desc, eq, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/lib/db/client";
import { performanceReviews, staff } from "@/lib/db/schema";
import { FLOW_ERROR, flowError } from "@/lib/project-flow/errors";
import { recordChange } from "@/lib/repositories/history-repository";
import type { PerformanceReview, PerformanceReviewDraft } from "@/lib/types/talentos-v2";
import { reviewHistoryText } from "@/lib/talentos-v2/reviews";

/**
 * Evaluaciones de desempeño (#1287, D16). Soft delete; every create, edit and
 * delete is a `history_events` row of entity `staff` (field `evaluacion`) on the
 * evaluated person. Errors thrown as `flowError` codes: NOT_FOUND.
 */

type Tx = Pick<typeof db, "select" | "insert" | "update">;

const reviewer = alias(staff, "reviewer");

const columns = {
  id: performanceReviews.id,
  staffId: performanceReviews.staffId,
  periodLabel: performanceReviews.periodLabel,
  reviewedOn: performanceReviews.reviewedOn,
  score: performanceReviews.score,
  feedback: performanceReviews.feedback,
  reviewerId: performanceReviews.reviewerId,
  reviewerName: reviewer.name,
};

type Row = {
  id: string;
  staffId: string;
  periodLabel: string;
  reviewedOn: string;
  score: string;
  feedback: string | null;
  reviewerId: string | null;
  reviewerName: string | null;
};

const toReview = (row: Row): PerformanceReview => ({ ...row, score: Number(row.score) });

/** True when `viewerId` is the leader of `staffId`. */
export async function isLeaderOf(viewerId: string, staffId: string, tx: Pick<typeof db, "select"> = db): Promise<boolean> {
  const [row] = await tx.select({ leaderId: staff.leaderId }).from(staff).where(eq(staff.id, staffId)).limit(1);
  return row?.leaderId === viewerId;
}

/** The evaluaciones of a person, newest first. */
export async function listReviews(staffId: string, tx: Pick<typeof db, "select"> = db): Promise<PerformanceReview[]> {
  const rows = await tx
    .select(columns)
    .from(performanceReviews)
    .leftJoin(reviewer, eq(reviewer.id, performanceReviews.reviewerId))
    .where(and(eq(performanceReviews.staffId, staffId), isNull(performanceReviews.deletedAt)))
    .orderBy(desc(performanceReviews.reviewedOn), desc(performanceReviews.createdAt));
  return rows.map(toReview);
}

/** One live evaluación, or null. */
export async function getReview(id: string, tx: Pick<typeof db, "select"> = db): Promise<PerformanceReview | null> {
  const [row] = await tx
    .select(columns)
    .from(performanceReviews)
    .leftJoin(reviewer, eq(reviewer.id, performanceReviews.reviewerId))
    .where(and(eq(performanceReviews.id, id), isNull(performanceReviews.deletedAt)))
    .limit(1);
  return row ? toReview(row) : null;
}

async function staffExists(id: string, tx: Pick<typeof db, "select">): Promise<boolean> {
  const [row] = await tx.select({ id: staff.id }).from(staff).where(eq(staff.id, id)).limit(1);
  return Boolean(row);
}

export async function createReview(draft: PerformanceReviewDraft, actorId: string): Promise<PerformanceReview> {
  return db.transaction(async (tx) => {
    if (!(await staffExists(draft.staffId, tx))) throw flowError(FLOW_ERROR.NOT_FOUND, "staff");
    const [inserted] = await tx
      .insert(performanceReviews)
      .values({
        staffId: draft.staffId,
        periodLabel: draft.periodLabel,
        reviewedOn: draft.reviewedOn,
        score: draft.score.toFixed(1),
        feedback: draft.feedback,
        reviewerId: actorId,
      })
      .returning({ id: performanceReviews.id });
    const created = await getReview(inserted.id, tx as unknown as Tx);
    if (!created) throw flowError(FLOW_ERROR.NOT_FOUND, "review");
    await recordChange(
      { entity: "staff", entityId: draft.staffId, actorId, field: "evaluacion", before: null, after: reviewHistoryText(created) },
      tx,
    );
    return created;
  });
}

export async function updateReview(
  id: string,
  patch: Partial<Omit<PerformanceReviewDraft, "staffId">>,
  actorId: string,
): Promise<PerformanceReview> {
  return db.transaction(async (tx) => {
    const before = await getReview(id, tx as unknown as Tx);
    if (!before) throw flowError(FLOW_ERROR.NOT_FOUND, "review");
    const set: Partial<typeof performanceReviews.$inferInsert> = {};
    if (patch.periodLabel !== undefined) set.periodLabel = patch.periodLabel;
    if (patch.reviewedOn !== undefined) set.reviewedOn = patch.reviewedOn;
    if (patch.score !== undefined) set.score = patch.score.toFixed(1);
    if (patch.feedback !== undefined) set.feedback = patch.feedback;
    if (Object.keys(set).length > 0) {
      await tx.update(performanceReviews).set(set).where(eq(performanceReviews.id, id));
    }
    const after = (await getReview(id, tx as unknown as Tx)) ?? before;
    await recordChange(
      { entity: "staff", entityId: before.staffId, actorId, field: "evaluacion", before: reviewHistoryText(before), after: reviewHistoryText(after) },
      tx,
    );
    return after;
  });
}

export async function softDeleteReview(id: string, actorId: string): Promise<{ id: string; staffId: string }> {
  return db.transaction(async (tx) => {
    const before = await getReview(id, tx as unknown as Tx);
    if (!before) throw flowError(FLOW_ERROR.NOT_FOUND, "review");
    await tx.update(performanceReviews).set({ deletedAt: new Date() }).where(eq(performanceReviews.id, id));
    await recordChange(
      { entity: "staff", entityId: before.staffId, actorId, field: "evaluacion", before: reviewHistoryText(before), after: null },
      tx,
    );
    return { id, staffId: before.staffId };
  });
}
