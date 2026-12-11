import { jsonb, pgTable, text } from "drizzle-orm/pg-core";

// Small values the system keeps between runs, by key, such as the time of the last CDN purge request.
export const systemState = pgTable("system_state", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});
