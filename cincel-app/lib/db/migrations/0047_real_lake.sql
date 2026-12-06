CREATE TABLE "core"."client_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contact_id" uuid NOT NULL,
	"author_id" uuid,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "client_notes_body_len_check" CHECK (char_length("core"."client_notes"."body") between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "core"."contacts" ADD COLUMN "legal_name" text;--> statement-breakpoint
ALTER TABLE "core"."contacts" ADD COLUMN "industry" text;--> statement-breakpoint
ALTER TABLE "core"."contacts" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "core"."contacts" ADD COLUMN "archived_by" uuid;--> statement-breakpoint
ALTER TABLE "core"."client_notes" ADD CONSTRAINT "client_notes_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "core"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."client_notes" ADD CONSTRAINT "client_notes_author_id_staff_id_fk" FOREIGN KEY ("author_id") REFERENCES "core"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_client_notes_contact" ON "core"."client_notes" USING btree ("contact_id","created_at" DESC NULLS LAST) WHERE "core"."client_notes"."deleted_at" is null;--> statement-breakpoint
ALTER TABLE "core"."contacts" ADD CONSTRAINT "contacts_archived_by_staff_id_fk" FOREIGN KEY ("archived_by") REFERENCES "core"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_contacts_type_archived" ON "core"."contacts" USING btree ("type","archived_at") WHERE "core"."contacts"."deleted_at" is null;--> statement-breakpoint
INSERT INTO "core"."client_notes" ("contact_id", "author_id", "body", "created_at")
SELECT "id", NULL, left(btrim("notes"), 1000), "created_at"
FROM "core"."contacts"
WHERE "notes" IS NOT NULL AND btrim("notes") <> '' AND "deleted_at" IS NULL;
