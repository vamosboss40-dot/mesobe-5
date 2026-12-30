CREATE TABLE "access_gates" (
	"telegram_id" text PRIMARY KEY NOT NULL,
	"created_at" bigint NOT NULL,
	"verified_at" bigint
);

--> statement-breakpoint
INSERT INTO "access_gates" ("telegram_id", "created_at", "verified_at")
SELECT "telegram_id", (EXTRACT(EPOCH FROM now()) * 1000)::bigint, (EXTRACT(EPOCH FROM now()) * 1000)::bigint
FROM "melon_wallets"
ON CONFLICT ("telegram_id") DO NOTHING;
