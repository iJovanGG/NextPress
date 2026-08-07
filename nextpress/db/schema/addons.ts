import { isNull, sql } from "drizzle-orm";
import {
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  unique,
} from "drizzle-orm/pg-core";

export const addonStatuses = ["active", "inactive"] as const;
export type AddonStatus = (typeof addonStatuses)[number];

export const addonStatusEnum = pgEnum("addon_status", addonStatuses);

// Which root the addon belongs to: plugins or themes.
export const addonTypes = ["plugin", "theme"] as const;
export type AddonType = (typeof addonTypes)[number];

export const addonTypeEnum = pgEnum("addon_type", addonTypes);

// The inventory of uploaded addons, plus the activation state of shipped ones.
// A row with a download_location is an uploaded addon; a row without one is a
// shipped addon, whose folder is in the image and whose files disk decides.
export const addons = pgTable(
  "addons",
  {
    id: serial("id").primaryKey(),

    // manifest.name. With type and version it is the identity, so a plugin and
    // a theme may share a name. A rename is a different addon.
    name: text("name").notNull(),

    type: addonTypeEnum("type").notNull().default("plugin"),

    // Display text. Falls back to name when absent.
    nameLabel: text("name_label"),

    description: text("description"),

    // Semver from the manifest.
    version: text("version"),

    // SHA-256 of the uploaded zip. Null for a shipped addon.
    sha: text("sha"),

    // The object key of the uploaded zip in the addon bucket. Null for a
    // shipped addon.
    downloadLocation: text("download_location"),

    status: addonStatusEnum("status").notNull().default("inactive"),

    addedDate: timestamp("added_date", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("addons_type_name_version_unique").on(table.type, table.name, table.version),
    // One active version per addon.
    uniqueIndex("addons_one_active_per_name")
      .on(table.type, table.name)
      .where(sql`${table.status} = 'active'`),
    // One shipped row per addon.
    uniqueIndex("addons_one_shipped_per_name")
      .on(table.type, table.name)
      .where(isNull(table.downloadLocation)),
  ]
);

export type Addon = typeof addons.$inferSelect;
export type NewAddon = typeof addons.$inferInsert;
