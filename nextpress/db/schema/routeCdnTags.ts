import { index, pgTable, text } from "drizzle-orm/pg-core";

// The CDN tags of one public URL path, each `name:value`. A render writes the row after the
// response, and a change that affects the path deletes it.
export const routeCdnTags = pgTable(
  "route_cdn_tags",
  {
    urlPath: text("url_path").primaryKey(),
    tags: text("tags").array().notNull(),
  },
  (table) => [
    index("route_cdn_tags_tags_idx").using("gin", table.tags),
    // A normal index cannot serve `like 'path/%'` in a non-C collation.
    index("route_cdn_tags_path_prefix_idx").using("btree", table.urlPath.op("text_pattern_ops")),
  ]
);
