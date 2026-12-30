CREATE TABLE "daily_bonus_ad_views" (
	"telegram_id" text NOT NULL,
	"day" text NOT NULL,
	"completed_at" bigint NOT NULL,
	CONSTRAINT "daily_bonus_ad_views_telegram_id_day_pk" PRIMARY KEY("telegram_id","day")
);
