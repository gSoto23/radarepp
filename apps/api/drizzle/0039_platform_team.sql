CREATE TABLE "auth"."team" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"role" text NOT NULL,
	CONSTRAINT "team_role_is_known" CHECK ("auth"."team"."role" in ('support', 'billing'))
);
--> statement-breakpoint
ALTER TABLE "auth"."team" ADD CONSTRAINT "team_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
GRANT SELECT ON "auth"."team" TO radarepp_auth;
--> statement-breakpoint
-- Apart from the administrators, which still no role of the API can name.
GRANT SELECT, INSERT, UPDATE (role), DELETE ON "auth"."team" TO radarepp_admin;
