CREATE TYPE "core"."task_open_mode" AS ENUM('panel', 'ventana');--> statement-breakpoint
ALTER TABLE "core"."user_preferences" ADD COLUMN "task_open_mode" "core"."task_open_mode";