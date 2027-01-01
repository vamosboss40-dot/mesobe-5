CREATE TABLE "social_task_proof_uploads" (
	"id" text PRIMARY KEY NOT NULL,
	"telegram_id" text NOT NULL,
	"screenshot_handle" text NOT NULL,
	"created_at" bigint NOT NULL,
	"used_at" bigint
);
--> statement-breakpoint
CREATE TABLE "social_task_submissions" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"telegram_id" text NOT NULL,
	"profile_url" text NOT NULL,
	"screenshot_handle" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" bigint NOT NULL,
	"reviewed_at" bigint,
	"reviewed_by" text,
	"review_note" text
);
--> statement-breakpoint
ALTER TABLE "social_campaigns" ADD COLUMN "task_url" text;--> statement-breakpoint
CREATE UNIQUE INDEX "social_task_submissions_campaign_user_idx" ON "social_task_submissions" USING btree ("campaign_id","telegram_id");--> statement-breakpoint
CREATE INDEX "social_task_submissions_status_created_idx" ON "social_task_submissions" USING btree ("status","created_at");