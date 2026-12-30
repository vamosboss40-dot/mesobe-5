CREATE TABLE "reward_events" (
	"id" text PRIMARY KEY NOT NULL,
	"event_key" text NOT NULL,
	"telegram_id" text NOT NULL,
	"ad_type" text NOT NULL,
	"source" text NOT NULL,
	"amount" integer NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "reward_events_event_key_unique" UNIQUE("event_key")
);
--> statement-breakpoint
CREATE INDEX "reward_events_user_idx" ON "reward_events" USING btree ("telegram_id");