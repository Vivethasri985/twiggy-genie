CREATE TABLE "throttle" (
	"key" text PRIMARY KEY NOT NULL,
	"window" integer NOT NULL,
	"hits" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "status_override" text;--> statement-breakpoint
ALTER TABLE "order_preview" ADD COLUMN "required_confirmations" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "order_preview" ADD COLUMN "ack_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "order_preview" ADD COLUMN "confirmations_satisfied_at" timestamp with time zone;--> statement-breakpoint
UPDATE order_preview SET required_confirmations = CASE WHEN requires_high_value_confirmation THEN ARRAY['HIGH_VALUE'] ELSE ARRAY[]::text[] END, confirmations_satisfied_at = high_value_confirmed_at, expires_at = least(expires_at, now());--> statement-breakpoint
UPDATE "order" SET status_override = 'CANCELLED' WHERE cancelled_at IS NOT NULL;--> statement-breakpoint
ALTER TABLE "order_preview" DROP COLUMN "requires_high_value_confirmation";--> statement-breakpoint
ALTER TABLE "order_preview" DROP COLUMN "high_value_confirmed_at";