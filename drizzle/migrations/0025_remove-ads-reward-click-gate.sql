UPDATE "ad_views" SET "status" = 'expired' WHERE "status" = 'clicked';--> statement-breakpoint
ALTER TABLE "ad_views" DROP COLUMN "clicked_at";--> statement-breakpoint
ALTER TABLE "ad_views" DROP COLUMN "adsgram_verified_at";
