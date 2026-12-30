CREATE TABLE "redeem_code_claims" (
	"code" text NOT NULL,
	"telegram_id" text NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "redeem_code_claims_code_telegram_id_pk" PRIMARY KEY("code","telegram_id")
);
--> statement-breakpoint
CREATE TABLE "redeem_codes" (
	"code" text PRIMARY KEY NOT NULL,
	"amount_mesobe" integer NOT NULL,
	"max_redemptions" integer NOT NULL,
	"redeemed_count" integer DEFAULT 0 NOT NULL,
	"created_at" bigint NOT NULL
);
