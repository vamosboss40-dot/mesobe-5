ALTER TABLE "social_task_proof_uploads" ALTER COLUMN "screenshot_handle" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "social_task_submissions" ALTER COLUMN "screenshot_handle" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "social_task_proof_uploads" ADD COLUMN "telegram_file_id" text;--> statement-breakpoint
ALTER TABLE "social_task_proof_uploads" ADD COLUMN "telegram_chat_id" text;--> statement-breakpoint
ALTER TABLE "social_task_proof_uploads" ADD COLUMN "telegram_message_id" integer;--> statement-breakpoint
ALTER TABLE "social_task_proof_uploads" ADD COLUMN "mime_type" text;--> statement-breakpoint
ALTER TABLE "social_task_proof_uploads" ADD COLUMN "uploaded_at" bigint;--> statement-breakpoint
ALTER TABLE "social_task_submissions" ADD COLUMN "telegram_file_id" text;--> statement-breakpoint
ALTER TABLE "social_task_submissions" ADD COLUMN "telegram_chat_id" text;--> statement-breakpoint
ALTER TABLE "social_task_submissions" ADD COLUMN "telegram_message_id" integer;--> statement-breakpoint
ALTER TABLE "social_task_submissions" ADD COLUMN "mime_type" text;--> statement-breakpoint
ALTER TABLE "social_task_submissions" ADD COLUMN "uploaded_at" bigint;