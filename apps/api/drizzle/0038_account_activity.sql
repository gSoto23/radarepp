CREATE SCHEMA "administration";
--> statement-breakpoint
CREATE TABLE "administration"."notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"text" text NOT NULL,
	"written_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "managers" ADD COLUMN "last_entry_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "administration"."notes" ADD CONSTRAINT "notes_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notes_company_id_created_at_index" ON "administration"."notes" USING btree ("company_id","created_at");--> statement-breakpoint
GRANT USAGE ON SCHEMA administration TO radarepp_admin;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "administration"."notes" TO radarepp_admin;
--> statement-breakpoint
-- Signing in writes when, and can change nothing else of a manager.
CREATE POLICY note_entry ON "managers" FOR UPDATE TO radarepp_auth USING (true);
--> statement-breakpoint
GRANT UPDATE (last_entry_at) ON "managers" TO radarepp_auth;
--> statement-breakpoint
-- It runs as the owner, because the role of the platform cannot read what a company keeps, and it
-- answers with nothing about the people: how many scans, and which steps of the start are done.
CREATE FUNCTION administration.account_activity()
	RETURNS TABLE (company_id uuid, scans integer, last_scan_at timestamptz, done text[])
	LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
	SELECT c.id,
		(SELECT count(*) FROM public.gate_entries e
			WHERE e.company_id = c.id AND e.scanned_at > now() - interval '7 days')::integer,
		(SELECT max(e.scanned_at) FROM public.gate_entries e WHERE e.company_id = c.id),
		array_remove(ARRAY[
			CASE WHEN EXISTS (SELECT FROM public.managers m JOIN auth.account a ON a.user_id = m.user_id
				WHERE m.company_id = c.id) THEN 'entered' END,
			CASE WHEN EXISTS (SELECT FROM public.position_equipment p
				WHERE p.company_id = c.id) THEN 'equipment' END,
			CASE WHEN EXISTS (SELECT FROM public.people p
				WHERE p.company_id = c.id AND p.kind = 'plant') THEN 'people' END,
			CASE WHEN EXISTS (SELECT FROM public.course_versions v
				WHERE v.company_id = c.id AND v.audience = 'plant') THEN 'induction' END,
			CASE WHEN EXISTS (SELECT FROM public.deliveries d
				WHERE d.company_id = c.id AND d.kind = 'delivered') THEN 'delivery' END,
			CASE WHEN EXISTS (SELECT FROM public.gate_phones g
				WHERE g.company_id = c.id AND g.connected_at IS NOT NULL
					AND g.disconnected_at IS NULL) THEN 'device' END
		], NULL)
	FROM public.companies c
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION administration.account_activity() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION administration.account_activity() TO radarepp_admin;
