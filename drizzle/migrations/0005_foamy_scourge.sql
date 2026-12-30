CREATE TABLE "client_ips" (
	"telegram_id" text NOT NULL,
	"ip" text NOT NULL,
	"last_seen_at" bigint NOT NULL,
	CONSTRAINT "client_ips_telegram_id_ip_pk" PRIMARY KEY("telegram_id","ip")
);
--> statement-breakpoint
ALTER TABLE "referrals" ADD COLUMN "blocked_reason" text;--> statement-breakpoint
CREATE INDEX "client_ips_ip_idx" ON "client_ips" USING btree ("ip");