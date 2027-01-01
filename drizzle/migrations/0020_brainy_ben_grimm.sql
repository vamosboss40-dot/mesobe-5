CREATE TABLE "leaderboard_settings" (
	"id" text PRIMARY KEY NOT NULL,
	"cycle_started_at" bigint NOT NULL
);
--> statement-breakpoint
INSERT INTO "leaderboard_settings" ("id", "cycle_started_at")
VALUES ('main', (extract(epoch from now()) * 1000)::bigint)
ON CONFLICT ("id") DO NOTHING;
