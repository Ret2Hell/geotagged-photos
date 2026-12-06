CREATE TABLE "uploads" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"object_key" text NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"byte_size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uploads_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "uploads_latitude_range" CHECK ("uploads"."latitude" BETWEEN -90 AND 90),
	CONSTRAINT "uploads_longitude_range" CHECK ("uploads"."longitude" BETWEEN -180 AND 180),
	CONSTRAINT "uploads_byte_size_positive" CHECK ("uploads"."byte_size" > 0)
);
--> statement-breakpoint
CREATE INDEX "uploads_created_idx" ON "uploads" USING btree ("created_at");