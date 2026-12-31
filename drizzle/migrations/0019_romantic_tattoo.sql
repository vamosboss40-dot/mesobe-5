CREATE TABLE IF NOT EXISTS "telegram_broadcast_image_uploads" (
	"id" text PRIMARY KEY NOT NULL,
	"created_by" text NOT NULL,
	"telegram_file_id" text NOT NULL,
	"telegram_chat_id" text NOT NULL,
	"telegram_message_id" integer NOT NULL,
	"mime_type" text NOT NULL,
	"uploaded_at" bigint NOT NULL,
	"used_at" bigint
);
--> statement-breakpoint
ALTER TABLE "telegram_broadcasts" ADD COLUMN IF NOT EXISTS "telegram_file_id" text;--> statement-breakpoint
ALTER TABLE "telegram_broadcasts" ADD COLUMN IF NOT EXISTS "telegram_chat_id" text;--> statement-breakpoint
ALTER TABLE "telegram_broadcasts" ADD COLUMN IF NOT EXISTS "telegram_message_id" integer;--> statement-breakpoint
ALTER TABLE "telegram_broadcasts" ADD COLUMN IF NOT EXISTS "image_mime_type" text;
