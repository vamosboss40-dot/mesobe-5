CREATE TABLE "wallet_payout_addresses" (
	"telegram_id" text PRIMARY KEY NOT NULL,
	"telebirr_phone" text,
	"usdt_bep20_address" text,
	"updated_at" bigint NOT NULL
);
