CREATE TABLE "daily_bonus_claims" (
	"telegram_id" text NOT NULL,
	"day" text NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "daily_bonus_claims_telegram_id_day_pk" PRIMARY KEY("telegram_id","day")
);
