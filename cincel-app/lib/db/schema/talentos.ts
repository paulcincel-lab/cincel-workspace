import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, numeric, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { core, foldedText, soft, stamps } from "./_schema";
import { staff } from "./people";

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
