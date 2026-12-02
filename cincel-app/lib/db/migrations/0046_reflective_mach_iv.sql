ALTER TABLE "core"."staff" ADD COLUMN "leader_id" uuid;--> statement-breakpoint
ALTER TABLE "core"."staff" ADD CONSTRAINT "staff_leader_id_staff_id_fk" FOREIGN KEY ("leader_id") REFERENCES "core"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_staff_leader" ON "core"."staff" USING btree ("leader_id") WHERE "core"."staff"."leader_id" is not null;--> statement-breakpoint
ALTER TABLE "core"."staff" ADD CONSTRAINT "staff_leader_not_self_check" CHECK ("core"."staff"."leader_id" is null or "core"."staff"."leader_id" <> "core"."staff"."id");