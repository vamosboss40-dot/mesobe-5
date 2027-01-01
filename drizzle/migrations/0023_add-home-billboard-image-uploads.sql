CREATE TABLE "home_billboard_image_uploads" (
	"id" text PRIMARY KEY NOT NULL,
	"created_by" text NOT NULL,
	"telegram_file_id" text NOT NULL,
	"mime_type" text NOT NULL,
	"uploaded_at" bigint NOT NULL
);
