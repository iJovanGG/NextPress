import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// A purge that waits for the purge job: one Cloudflare tag, or `purge_everything`. The job
// sends it once it is older than the delay, and deletes it after Cloudflare accepts it.
export const cdnPurgeActions = pgTable("cdn_purge_actions", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  action: text("action").notNull(),
  requestedOn: timestamp("requested_on", { withTimezone: true }).notNull().defaultNow(),
});
