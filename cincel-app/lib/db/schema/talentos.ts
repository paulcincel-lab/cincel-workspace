import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, numeric, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { core, foldedText, projectKind, soft, stamps } from "./_schema";
import { staff } from "./people";
import { projects } from "./projects";

/** Talentos v2 (D17): free skill labels of a person, with suggestions from the labels already used. */
export const staffSkills = core.table(
  "staff_skills",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    ...stamps,
  },
  (t) => [
    check("staff_skills_label_len_check", sql`char_length(${t.label}) between 1 and 60`),
    // One label per person, compared folded (case and accents).
    uniqueIndex("staff_skills_staff_label_folded_uq").on(t.staffId, foldedText(t.label)),
  ]
);

/** Talentos v2 (D15): the catalog of prestaciones, managed in Ajustes › Prestaciones. */
export const benefits = core.table(
  "benefits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    /** Name of a lucide icon; null = the default one. */
    icon: text("icon"),
    description: text("description"),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    ...stamps,
  },
  (t) => [uniqueIndex("benefits_name_lower_uq").on(sql`lower(${t.name})`)]
);

/** Talentos v2 (D15): the prestaciones assigned to a person ("Bienestar Cincel"). */
export const staffBenefits = core.table(
  "staff_benefits",
  {
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    benefitId: uuid("benefit_id")
      .notNull()
      .references(() => benefits.id, { onDelete: "cascade" }),
    ...stamps,
  },
  (t) => [primaryKey({ columns: [t.staffId, t.benefitId] }), index("idx_staff_benefits_benefit").on(t.benefitId)]
);

/** Talentos v2 (D16): an evaluación de desempeño of a person. */
export const performanceReviews = core.table(
  "performance_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    /** Free label of the period, "2026 · 2.º semestre". */
    periodLabel: text("period_label").notNull(),
    reviewedOn: date("reviewed_on").notNull(),
    /** 1.0 to 5.0 in steps of 0.1. */
    score: numeric("score", { precision: 2, scale: 1 }).notNull(),
    feedback: text("feedback"),
    reviewerId: uuid("reviewer_id").references(() => staff.id, { onDelete: "set null" }),
    ...stamps,
    ...soft,
  },
  (t) => [
    check("performance_reviews_score_check", sql`${t.score} between 1 and 5`),
    index("idx_performance_reviews_staff")
      .on(t.staffId, t.reviewedOn.desc())
      .where(sql`${t.deletedAt} is null`),
  ]
);

/** Talentos v2 (D14): a client rating of a finished project, entered by an admin at closing. */
export const projectClientRatings = core.table(
  "project_client_ratings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** 1 to 5. */
    rating: integer("rating").notNull(),
    comment: text("comment"),
    ratedById: uuid("rated_by_id").references(() => staff.id, { onDelete: "set null" }),
    ...stamps,
  },
  (t) => [
    check("project_client_ratings_rating_check", sql`${t.rating} between 1 and 5`),
    uniqueIndex("project_client_ratings_project_uq").on(t.projectId),
  ]
);

/** Talentos v2 (D14): the nightly "Análisis de Chavita" of a person, one row each; rows without data stay null. */
export const staffAnalysis = core.table("staff_analysis", {
  staffId: uuid("staff_id")
    .primaryKey()
    .references(() => staff.id, { onDelete: "cascade" }),
  summary: text("summary"),
  destacaEn: projectKind("destaca_en"),
  /** Average delivery against the due date, in days; negative = ahead of plan. */
  entregaVsPlanDays: numeric("entrega_vs_plan_days", { precision: 7, scale: 1, mode: "number" }),
  ratingAverage: numeric("rating_average", { precision: 3, scale: 2, mode: "number" }),
  ratingCount: integer("rating_count"),
  /** Up to three comments, as a JSON array of strings. */
  mejoresComentarios: jsonb("mejores_comentarios").$type<string[]>(),
  /** Hash of the metrics the summary was written from; the model runs again only when it changes. */
  inputsHash: text("inputs_hash"),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
  ...stamps,
});
