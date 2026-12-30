CREATE TABLE "referrals" (
	"invitee_telegram_id" text PRIMARY KEY NOT NULL,
	"referrer_telegram_id" text NOT NULL,
	"created_at" bigint NOT NULL,
	"qualified_at" bigint
);
--> statement-breakpoint
CREATE INDEX "referrals_referrer_idx" ON "referrals" USING btree ("referrer_telegram_id");