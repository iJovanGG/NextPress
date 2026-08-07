import { customType, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Not drizzle's jsonb: postgres-js already parses jsonb on read, and drizzle's
// column parses a string result again, so a stored "1" would read back as 1.
const jsonValue = customType<{ data: unknown; driverData: unknown }>({
  dataType: () => "jsonb",
  toDriver: (value) => JSON.stringify(value),
  fromDriver: (value) => value,
});

// Key/value settings. The key is the identity -- no serial id, same reasoning
// as addons.name. Values are JSON, typed by the control that edits them.
export const siteOptions = pgTable("site_options", {
  key: text("key").primaryKey(),

  value: jsonValue("value").notNull(),

  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type SiteOption = typeof siteOptions.$inferSelect;
export type NewSiteOption = typeof siteOptions.$inferInsert;
