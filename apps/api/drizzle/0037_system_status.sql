CREATE SCHEMA "system";
--> statement-breakpoint
CREATE TABLE "system"."errors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fingerprint" text NOT NULL,
	"source" text NOT NULL,
	"title" text NOT NULL,
	"detail" text NOT NULL,
	"times" integer NOT NULL,
	"version" text NOT NULL,
	"first_at" timestamp with time zone NOT NULL,
	"last_at" timestamp with time zone NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "errors_fingerprint_unique" UNIQUE("fingerprint")
);
--> statement-breakpoint
CREATE TABLE "system"."last_copy" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"outcome" text NOT NULL,
	"told_at" timestamp with time zone NOT NULL,
	"done_at" timestamp with time zone,
	CONSTRAINT "only_one" CHECK ("system"."last_copy"."id")
);
--> statement-breakpoint
GRANT USAGE ON SCHEMA system TO radarepp_admin;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "system"."errors" TO radarepp_admin;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "system"."last_copy" TO radarepp_admin;
