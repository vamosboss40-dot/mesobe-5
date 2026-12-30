CREATE TABLE "campaign_deposits" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"telegram_id" text NOT NULL,
	"amount" integer NOT NULL,
	"fee_amount" integer NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campaign_refunds" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"telegram_id" text NOT NULL,
	"amount" integer NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campaign_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"reporter_telegram_id" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "social_campaigns" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_telegram_id" text NOT NULL,
	"chat_id" text NOT NULL,
	"chat_title" text NOT NULL,
	"chat_username" text,
	"reward_per_join" integer NOT NULL,
	"target_joins" integer NOT NULL,
	"completed_count" integer DEFAULT 0 NOT NULL,
	"fee_percent" integer NOT NULL,
	"fee_amount" integer DEFAULT 0 NOT NULL,
	"escrow_total" integer DEFAULT 0 NOT NULL,
	"escrow_remaining" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"report_count" integer DEFAULT 0 NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "social_task_claims" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"telegram_id" text NOT NULL,
	"amount" integer NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telegram_blocklist" (
	"telegram_id" text PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "campaign_deposits_campaign_idx" ON "campaign_deposits" USING btree ("campaign_id");--> statement-breakpoint
CREATE UNIQUE INDEX "campaign_refunds_campaign_idx" ON "campaign_refunds" USING btree ("campaign_id");--> statement-breakpoint
CREATE UNIQUE INDEX "campaign_reports_campaign_reporter_idx" ON "campaign_reports" USING btree ("campaign_id","reporter_telegram_id");--> statement-breakpoint
CREATE INDEX "social_campaigns_status_idx" ON "social_campaigns" USING btree ("status");--> statement-breakpoint
CREATE INDEX "social_campaigns_owner_idx" ON "social_campaigns" USING btree ("owner_telegram_id");--> statement-breakpoint
CREATE UNIQUE INDEX "social_task_claims_campaign_user_idx" ON "social_task_claims" USING btree ("campaign_id","telegram_id");