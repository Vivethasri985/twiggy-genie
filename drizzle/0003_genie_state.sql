CREATE TABLE "genie_state" (
	"user_id" text PRIMARY KEY NOT NULL,
	"state" jsonb NOT NULL,
	"revision" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "genie_state" ADD CONSTRAINT "genie_state_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;