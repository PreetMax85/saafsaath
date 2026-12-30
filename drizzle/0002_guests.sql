CREATE TABLE "guests" (
	"id" text PRIMARY KEY NOT NULL,
	"cleanup_id" text NOT NULL,
	"name" text NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "guests" ADD CONSTRAINT "guests_cleanup_id_cleanups_id_fk" FOREIGN KEY ("cleanup_id") REFERENCES "public"."cleanups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "guests_cleanup_idx" ON "guests" USING btree ("cleanup_id");