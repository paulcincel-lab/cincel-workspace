CREATE TYPE "core"."contract_type" AS ENUM('tiempo_completo', 'medio_tiempo', 'por_proyecto', 'practicas');--> statement-breakpoint
CREATE TABLE "core"."benefits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"icon" text,
	"description" text,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "core"."performance_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"period_label" text NOT NULL,
	"reviewed_on" date NOT NULL,
	"score" numeric(2, 1) NOT NULL,
	"feedback" text,
	"reviewer_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "performance_reviews_score_check" CHECK ("core"."performance_reviews"."score" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "core"."staff_benefits" (
	"staff_id" uuid NOT NULL,
	"benefit_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_benefits_staff_id_benefit_id_pk" PRIMARY KEY("staff_id","benefit_id")
);
--> statement-breakpoint
CREATE TABLE "core"."staff_skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"label" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_skills_label_len_check" CHECK (char_length("core"."staff_skills"."label") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "core"."staff_profiles" ADD COLUMN "contract_type" "core"."contract_type";--> statement-breakpoint
ALTER TABLE "core"."performance_reviews" ADD CONSTRAINT "performance_reviews_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "core"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."performance_reviews" ADD CONSTRAINT "performance_reviews_reviewer_id_staff_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "core"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."staff_benefits" ADD CONSTRAINT "staff_benefits_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "core"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."staff_benefits" ADD CONSTRAINT "staff_benefits_benefit_id_benefits_id_fk" FOREIGN KEY ("benefit_id") REFERENCES "core"."benefits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."staff_skills" ADD CONSTRAINT "staff_skills_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "core"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "benefits_name_lower_uq" ON "core"."benefits" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "idx_performance_reviews_staff" ON "core"."performance_reviews" USING btree ("staff_id","reviewed_on" DESC NULLS LAST) WHERE "core"."performance_reviews"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "idx_staff_benefits_benefit" ON "core"."staff_benefits" USING btree ("benefit_id");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_skills_staff_label_folded_uq" ON "core"."staff_skills" USING btree ("staff_id",translate(lower(coalesce("label", '')), 'áàäâãåéèëêíìïîóòöôõúùüûñç', 'aaaaaaeeeeiiiiooooouuuunc'));