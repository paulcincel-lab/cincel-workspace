/**
 * Cron job `personas-analisis` (#1285, D14). Once per local day (window
 * `personas-analisis:<YYYY-MM-DD>`): recomputes the Análisis de Chavita of
 * every active person from data the app already has (closed tasks against
 * their due date, client ratings of their projects, evaluaciones) and stores
 * it in `staff_analysis`. Chavita writes the one-line summary with the
 * assistant provider only when the metrics changed since the last run; when
 * the provider is off or fails, a rule-based line is stored instead.
 */
import { generateText } from "ai";
import { and, eq, gte, isNotNull, isNull } from "drizzle-orm";

import { getLanguageModel, isAssistantConfigured } from "@/lib/assistant/provider";
import { registerJob, type CronJob } from "@/lib/cron/registry";
import { localIsoDate } from "@/lib/dashboard/task-trend";
import { performanceReviews, projectClientRatings, projectMembers, projects, staff, staffAnalysis, tasks } from "@/lib/db/schema";
import {
  ANALISIS_WINDOW_DAYS,
  SUMMARY_SYSTEM,
  cleanSummary,
  computeMetrics,
  fallbackSummary,
  hasAnalisisData,
  metricsHash,
  summaryPrompt,
  type AnalisisMetrics,
  type AnalisisTask,
} from "@/lib/personas-v2/analisis";
import type { OwnerDb } from "@/lib/repositories/owner-scoped";
import { TIME_TRACKING_TIME_ZONE } from "@/lib/time-tracking/local-time";

/** Chavita's line for the metrics; the rule-based one when the model is off or fails. */
export async function writeSummary(metrics: AnalisisMetrics): Promise<string | null> {
  if (!hasAnalisisData(metrics)) return null;
  if (isAssistantConfigured()) {
    try {
      const result = await generateText({ model: getLanguageModel(), system: SUMMARY_SYSTEM, prompt: summaryPrompt(metrics) });
      const line = cleanSummary(result.text);
      if (line) return line;
    } catch {
      // The model is optional: fall through to the rule-based line.
    }
  }
  return fallbackSummary(metrics);
}

/** Recomputes and stores the análisis of every active person; returns how many rows it wrote. */
export async function runPersonasAnalisis(db: OwnerDb, now: Date): Promise<number> {
  const since = new Date(now.getTime() - ANALISIS_WINDOW_DAYS * 86_400_000);
  const [people, taskRows, ratingRows, reviewRows, existing] = await Promise.all([
    db.select({ id: staff.id }).from(staff).where(eq(staff.active, true)),
    db
      .select({ staffId: tasks.managerId, kind: projects.projectKind, dueOn: tasks.commitmentDate, closedAt: tasks.closedAt })
      .from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .where(
        and(
          isNull(tasks.deletedAt),
          isNull(projects.deletedAt),
          eq(tasks.archived, false),
          isNotNull(tasks.managerId),
          isNotNull(tasks.commitmentDate),
          isNotNull(tasks.closedAt),
          gte(tasks.closedAt, since),
        ),
      ),
    db
      .select({ staffId: projectMembers.staffId, projectId: projectClientRatings.projectId, rating: projectClientRatings.rating })
      .from(projectClientRatings)
      .innerJoin(projectMembers, eq(projectMembers.projectId, projectClientRatings.projectId))
      .innerJoin(projects, eq(projects.id, projectClientRatings.projectId))
      .where(isNull(projects.deletedAt)),
    db
      .select({ staffId: performanceReviews.staffId, score: performanceReviews.score, feedback: performanceReviews.feedback, reviewedOn: performanceReviews.reviewedOn })
      .from(performanceReviews)
      .where(isNull(performanceReviews.deletedAt)),
    db.select({ staffId: staffAnalysis.staffId, inputsHash: staffAnalysis.inputsHash, summary: staffAnalysis.summary }).from(staffAnalysis),
  ]);

  const tasksAll: AnalisisTask[] = taskRows.flatMap((r) =>
    r.staffId && r.dueOn && r.closedAt
      ? [{ staffId: r.staffId, kind: r.kind, dueOn: r.dueOn, closedOn: localIsoDate(r.closedAt, TIME_TRACKING_TIME_ZONE) }]
      : [],
  );
  const known = new Map(existing.map((e) => [e.staffId, e]));
  let written = 0;

  for (const person of people) {
    const metrics = computeMetrics({
      staffId: person.id,
      tasks: tasksAll,
      ratings: ratingRows.filter((r) => r.staffId === person.id).map((r) => ({ projectId: r.projectId, rating: r.rating })),
      reviews: reviewRows.filter((r) => r.staffId === person.id).map((r) => ({ score: Number(r.score), feedback: r.feedback, reviewedOn: r.reviewedOn })),
    });
    const prev = known.get(person.id);
    if (!hasAnalisisData(metrics)) {
      // Nothing to show any more: drop the old row so the card hides.
      if (prev) {
        await db.delete(staffAnalysis).where(eq(staffAnalysis.staffId, person.id));
        written += 1;
      }
      continue;
    }
    const hash = metricsHash(metrics);
    const summary = prev && prev.inputsHash === hash && prev.summary ? prev.summary : await writeSummary(metrics);
    const row = {
      summary,
      destacaEn: metrics.destacaEn,
      entregaVsPlanDays: metrics.entregaVsPlanDays,
      ratingAverage: metrics.calificacionClientes?.average ?? null,
      ratingCount: metrics.calificacionClientes?.count ?? null,
      mejoresComentarios: metrics.mejoresComentarios,
      inputsHash: hash,
      computedAt: now,
      updatedAt: now,
    };
    await db
      .insert(staffAnalysis)
      .values({ staffId: person.id, ...row })
      .onConflictDoUpdate({ target: staffAnalysis.staffId, set: row });
    written += 1;
  }
  return written;
}

export const personasAnalisisJob: CronJob = {
  name: "personas-analisis",
  due: (now, tz) => ({ run: true, windowKey: `personas-analisis:${localIsoDate(now, tz)}` }),
  run: async ({ db, now }) => ({ count: await runPersonasAnalisis(db, now) }),
};

registerJob(personasAnalisisJob);
