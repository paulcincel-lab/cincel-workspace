ALTER TABLE "core"."drive_files" ADD COLUMN "parent_folder_id" text;--> statement-breakpoint
ALTER TABLE "core"."drive_files" ADD COLUMN "drive_created_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "idx_drive_files_parent_folder" ON "core"."drive_files" USING btree ("parent_folder_id","drive_created_at");