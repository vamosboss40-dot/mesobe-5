CREATE TABLE "rate_limit_buckets" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" bigint NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallet_deposit_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"telegram_id" text NOT NULL,
	"currency" text NOT NULL,
	"method" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"proof_ref" text NOT NULL,
	"proof_url" text,
	"admin_note" text,
	"reviewed_by" text,
	"reviewed_at" bigint,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "melon_wallets" ADD COLUMN "etb_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "melon_wallets" ADD COLUMN "usdt_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reward_events" ADD COLUMN "currency" text DEFAULT 'MESOBE' NOT NULL;--> statement-breakpoint
CREATE INDEX "wallet_deposit_requests_status_idx" ON "wallet_deposit_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "wallet_deposit_requests_user_idx" ON "wallet_deposit_requests" USING btree ("telegram_id");--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_deposit_requests_proof_idx" ON "wallet_deposit_requests" USING btree ("method","proof_ref");