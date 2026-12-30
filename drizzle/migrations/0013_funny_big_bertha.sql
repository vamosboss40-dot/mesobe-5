CREATE TABLE "telegram_bot_users" (
	"telegram_id" text PRIMARY KEY NOT NULL,
	"started_at" bigint NOT NULL,
	"blocked_at" bigint
);
--> statement-breakpoint
CREATE TABLE "telegram_broadcast_deliveries" (
	"id" text PRIMARY KEY NOT NULL,
	"broadcast_id" text NOT NULL,
	"telegram_id" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"queued_at" bigint NOT NULL,
	"sent_at" bigint
);
--> statement-breakpoint
CREATE TABLE "telegram_broadcasts" (
	"id" text PRIMARY KEY NOT NULL,
	"message" text NOT NULL,
	"image_url" text,
	"created_by" text NOT NULL,
	"created_at" bigint NOT NULL,
	"completed_at" bigint
);
--> statement-breakpoint
ALTER TABLE "telegram_broadcast_deliveries" ADD CONSTRAINT "telegram_broadcast_deliveries_broadcast_id_telegram_broadcasts_id_fk" FOREIGN KEY ("broadcast_id") REFERENCES "public"."telegram_broadcasts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_broadcast_deliveries" ADD CONSTRAINT "telegram_broadcast_deliveries_telegram_id_telegram_bot_users_telegram_id_fk" FOREIGN KEY ("telegram_id") REFERENCES "public"."telegram_bot_users"("telegram_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "telegram_broadcast_delivery_target_idx" ON "telegram_broadcast_deliveries" USING btree ("broadcast_id","telegram_id");--> statement-breakpoint
CREATE INDEX "telegram_broadcast_delivery_status_idx" ON "telegram_broadcast_deliveries" USING btree ("broadcast_id","status","queued_at");--> statement-breakpoint
CREATE INDEX "telegram_broadcasts_created_idx" ON "telegram_broadcasts" USING btree ("created_at");
--> statement-breakpoint
INSERT INTO "telegram_bot_users" ("telegram_id", "started_at")
SELECT "telegram_id", (EXTRACT(EPOCH FROM now()) * 1000)::bigint
FROM "melon_wallets"
ON CONFLICT ("telegram_id") DO NOTHING;
