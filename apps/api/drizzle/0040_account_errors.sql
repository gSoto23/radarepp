CREATE TABLE "system"."account_errors" (
	"company_id" uuid NOT NULL,
	"error_id" uuid NOT NULL,
	"times" integer NOT NULL,
	"first_at" timestamp with time zone NOT NULL,
	"last_at" timestamp with time zone NOT NULL,
	CONSTRAINT "account_errors_company_id_error_id_pk" PRIMARY KEY("company_id","error_id")
);
--> statement-breakpoint
ALTER TABLE "system"."account_errors" ADD CONSTRAINT "account_errors_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "system"."account_errors" ADD CONSTRAINT "account_errors_error_id_errors_id_fk" FOREIGN KEY ("error_id") REFERENCES "system"."errors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_errors_error_id_index" ON "system"."account_errors" USING btree ("error_id");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "system"."account_errors" TO radarepp_admin;
