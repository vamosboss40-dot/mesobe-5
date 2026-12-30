CREATE TABLE "lucky_box_opens" (
	"telegram_id" text NOT NULL,
	"box_number" integer NOT NULL,
	"amount" integer NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "lucky_box_opens_telegram_id_box_number_pk" PRIMARY KEY("telegram_id","box_number")
);
--> statement-breakpoint
CREATE TABLE "spin_days" (
	"telegram_id" text NOT NULL,
	"day" text NOT NULL,
	"spins_used" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "spin_days_telegram_id_day_pk" PRIMARY KEY("telegram_id","day")
);
