ALTER TABLE "notifications" ADD COLUMN "about_id" text;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "away_ms" integer DEFAULT 0 NOT NULL;