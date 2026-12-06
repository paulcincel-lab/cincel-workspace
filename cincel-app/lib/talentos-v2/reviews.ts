import { formatWorkspaceDate } from "@/lib/dates/zoned-formatters";
import { REVIEW_SCORE_MAX, REVIEW_SCORE_MIN, type PerformanceReview } from "@/lib/types/talentos-v2";

/** Pure helpers of the Evaluaciones card (#1287, D16). */

/** Who may read and write the evaluaciones of a person. */
export type ReviewAccess = { canWrite: boolean; canRead: boolean };

/**
 * D16: `canManagePeople` and the person's leader create and edit; the person
 * sees their own; nobody else sees any.
 */
export function resolveReviewAccess(input: { canManagePeople: boolean; isLeader: boolean; isSelf: boolean }): ReviewAccess {
  const canWrite = input.canManagePeople || input.isLeader;
  return { canWrite, canRead: canWrite || input.isSelf };
}

/** "4.5" with one decimal, es-MX. */
export function formatReviewScore(score: number): string {
  return score.toLocaleString("es-MX", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** "12 dic 2026"; "—" when unreadable. */
export function formatReviewDate(iso: string): string {
  return formatWorkspaceDate(iso, { day: "numeric", month: "short", year: "numeric" })?.replace(".", "") ?? "—";
}

/** Rounds to one decimal and keeps the score inside 1 to 5. */
export function clampReviewScore(value: number): number {
  const clamped = Math.min(REVIEW_SCORE_MAX, Math.max(REVIEW_SCORE_MIN, value));
  return Math.round(clamped * 10) / 10;
}

/** Parses the score field ("4,5" or "4.5"); null when it is not a number from 1 to 5. */
export function parseReviewScore(text: string): number | null {
  const n = Number(text.trim().replace(",", "."));
  if (text.trim() === "" || !Number.isFinite(n) || n < REVIEW_SCORE_MIN || n > REVIEW_SCORE_MAX) return null;
  return Math.round(n * 10) / 10;
}

/** Newest first by date, then by id for a stable order. */
export function sortReviews(reviews: readonly PerformanceReview[]): PerformanceReview[] {
  return [...reviews].sort((a, b) => (a.reviewedOn === b.reviewedOn ? a.id.localeCompare(b.id) : a.reviewedOn < b.reviewedOn ? 1 : -1));
}

/** The text of a history event for a review change. */
export function reviewHistoryText(review: Pick<PerformanceReview, "periodLabel" | "score">): string {
  return `${review.periodLabel}: ${formatReviewScore(review.score)}`;
}
