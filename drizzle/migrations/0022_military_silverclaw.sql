CREATE TABLE "home_billboard_events" (
	"id" text PRIMARY KEY NOT NULL,
	"event_key" text NOT NULL,
	"slide_id" text NOT NULL,
	"event_type" text NOT NULL,
	"telegram_id" text NOT NULL,
	"view_id" text NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "home_billboard_events_event_key_unique" UNIQUE("event_key")
);
--> statement-breakpoint
CREATE TABLE "home_billboard_slides" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"subtitle" text NOT NULL,
	"badge" text,
	"image_url" text NOT NULL,
	"aspect_ratio" text DEFAULT '16/9' NOT NULL,
	"cta_label" text NOT NULL,
	"action_type" text NOT NULL,
	"action_value" text NOT NULL,
	"provider" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"start_at" bigint,
	"end_at" bigint,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "home_billboard_events_slide_type_idx" ON "home_billboard_events" USING btree ("slide_id","event_type");--> statement-breakpoint
CREATE INDEX "home_billboard_slides_order_idx" ON "home_billboard_slides" USING btree ("is_active","priority");--> statement-breakpoint
INSERT INTO "home_billboard_slides" (
  "id", "title", "subtitle", "badge", "image_url", "aspect_ratio",
  "cta_label", "action_type", "action_value", "provider", "is_active",
  "priority", "start_at", "end_at", "created_at", "updated_at"
) VALUES
  (
    'earn-more', 'MESOBE EARN', 'Watch ads and complete tasks to grow your rewards.',
    'FEATURED', 'https://images.pexels.com/photos/6771669/pexels-photo-6771669.jpeg',
    '21/9', 'Start earning', 'route', '/earn', NULL, true, 10, NULL, NULL,
    (extract(epoch from now()) * 1000)::bigint,
    (extract(epoch from now()) * 1000)::bigint
  ),
  (
    'leaderboard-promo', '15-DAY LEADERBOARDS', 'Compete in Task + Ad or Active Referrals.',
    'PRIZES', 'https://images.pexels.com/photos/17668053/pexels-photo-17668053.jpeg',
    '21/9', 'View rankings', 'route', '/leaderboard', NULL, true, 20, NULL, NULL,
    (extract(epoch from now()) * 1000)::bigint,
    (extract(epoch from now()) * 1000)::bigint
  )
ON CONFLICT ("id") DO NOTHING;
