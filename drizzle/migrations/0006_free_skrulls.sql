CREATE TABLE "wallet_withdrawal_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"telegram_id" text NOT NULL,
	"currency" text NOT NULL,
	"method" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"destination" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"admin_note" text,
	"reviewed_by" text,
	"reviewed_at" bigint,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "wallet_withdrawal_requests_status_idx" ON "wallet_withdrawal_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "wallet_withdrawal_requests_user_idx" ON "wallet_withdrawal_requests" USING btree ("telegram_id");