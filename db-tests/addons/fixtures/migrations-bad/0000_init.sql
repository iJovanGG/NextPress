CREATE TABLE "migtest_bad" ("id" serial PRIMARY KEY NOT NULL);--> statement-breakpoint
SELECT * FROM "migtest_missing";
