CREATE TABLE "core"."project_client_ratings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"rating" integer NOT NULL,
	"comment" text,
	"rated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_client_ratings_rating_check" CHECK ("core"."project_client_ratings"."rating" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "core"."staff_analysis" (
	"staff_id" uuid PRIMARY KEY NOT NULL,
	"summary" text,
	"destaca_en" "core"."project_kind",
	"entrega_vs_plan_days" numeric(7, 1),
	"rating_average" numeric(3, 2),
	"rating_count" integer,
	"mejores_comentarios" jsonb,
	"inputs_hash" text,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core"."project_client_ratings" ADD CONSTRAINT "project_client_ratings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "core"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."project_client_ratings" ADD CONSTRAINT "project_client_ratings_rated_by_id_staff_id_fk" FOREIGN KEY ("rated_by_id") REFERENCES "core"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."staff_analysis" ADD CONSTRAINT "staff_analysis_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "core"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_client_ratings_project_uq" ON "core"."project_client_ratings" USING btree ("project_id");