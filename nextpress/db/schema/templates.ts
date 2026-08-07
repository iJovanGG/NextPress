import { index, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import type { RegionContent } from "NextPress/documents/regions";
import type { StyleMap } from "NextPress/documents/styleMap";
import type { TemplateType } from "NextPress/registries/types/templates";

// What a registered template stores: its changes, never the inventory. A row
// whose target is no longer registered is kept for a reactivated addon.
export const templates = pgTable(
  "templates",
  {
    // What the template is for: a page type name, a taxonomy name for an archive layout, or
    // CORE_ARCHIVE. Not a foreign key: the registry is the inventory. With `type` it is the
    // identity, and never appears in an update's SET.
    target: text("target").notNull(),
    type: text("type").notNull().$type<TemplateType>(),

    // The addon that registers the page type, or "core". Mirrored from the
    // registry so the list is one indexed query.
    source: text("source").notNull().default("core"),

    // A layout stores its full tree; a page template stores content keyed by
    // the layout's region names.
    content: jsonb("content").notNull().default([]).$type<RegionContent>(),

    // The Style and Advanced tab values, the same as pages.styleSettings.
    styleSettings: jsonb("style_settings").notNull().default({}).$type<StyleMap>(),

    // Only templateStylesheetPath is stored. Addons cannot declare options.
    templateOptions: jsonb("template_options")
      .notNull()
      .default({})
      .$type<{ templateStylesheetPath?: string }>(),

    // DERIVED from content, same contract as pages.elements.
    elements: jsonb("elements").notNull().default([]).$type<string[]>(),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.target, table.type] }),
    index("templates_source_idx").on(table.source),
  ]
);

export type TemplateWithStyles = typeof templates.$inferSelect;
export type Template = Omit<TemplateWithStyles, "styleSettings">;
export type NewTemplate = typeof templates.$inferInsert;
