CREATE TABLE "ad_views" (
	"id" text PRIMARY KEY NOT NULL,
	"telegram_id" text NOT NULL,
	"ad_type" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reward" integer NOT NULL,
	"created_at" bigint NOT NULL,
	"expires_at" bigint NOT NULL,
	"credited_at" bigint
);
--> statement-breakpoint
CREATE TABLE "melon_wallets" (
	"telegram_id" text PRIMARY KEY NOT NULL,
	"balance" integer DEFAULT 0 NOT NULL,
	"next_task_available_at" bigint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX "ad_views_user_type_idx" ON "ad_views" USING btree ("telegram_id","ad_type","credited_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ad_views_one_pending_idx" ON "ad_views" USING btree ("telegram_id","ad_type") WHERE status = 'pending';