ALTER TABLE "social_campaigns" ALTER COLUMN "chat_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "social_campaigns" ADD COLUMN "kind" text DEFAULT 'channel' NOT NULL;