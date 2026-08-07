import {
  check,
  customType,
  index,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
  varchar,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { SLUG_MAX_LENGTH } from "./slugLimits";

// Postgres's ltree extension, read and written as its dotted text form.
export const ltree = customType<{ data: string }>({
  dataType: () => "ltree",
});

// Also the rank order: a live url beats a fallback, which beats an old url.
export const routeTypes = ["canonical", "fallback", "redirect"] as const;
export type RouteType = (typeof routeTypes)[number];

export const routeTypeEnum = pgEnum("route_type", routeTypes);

// One URL segment per row: a URL resolves by one lookup on `url_path`. Two
// canonical rows may share a segment under one parent when their target types
// differ, so a page and a page type's root can both answer to /post. A
// `redirect` row is an old url of the canonical row it refers to, and sends
// traffic on to that row's current url (see nextpress/routing/resolveRoute.ts).
// A `fallback` row is a page's url under its type root, live only while the
// canonical row's target type is inactive.
export const routes = pgTable(
  "routes",
  {
    id: serial("id").primaryKey(),

    // A canonical row's parent, null at the root; a redirect row's canonical
    // row. No action on delete, so deleteRoute can re-parent and delete in one
    // statement: the check runs at its end.
    refId: integer("ref_id").references((): AnyPgColumn => routes.id),

    slug: varchar("slug", { length: SLUG_MAX_LENGTH }).notNull(),

    routeType: routeTypeEnum("route_type").notNull().default("canonical"),

    // What the target is, e.g. "pageType:post", "pageTax:post:category" or
    // "taxonomyRoot:category" (see nextpress/routing/routeTypes.ts).
    targetType: text("target_type").notNull(),

    // The row the target names, e.g. a page id. No foreign key, since the
    // table it points into depends on the target type; null is a segment
    // with nothing of its own to render (a page type's root).
    targetId: integer("target_id"),

    // The full URL, e.g. "post/hello". A trigger sets it when a canonical row
    // is inserted (parent's url_path + "/" + slug); moveRoute and deleteRoute
    // rewrite it. A redirect row's url_path is written directly by the app.
    urlPath: text("url_path").notNull().default(""),

    // A canonical row's fallback row, for a page under a term.
    fallbackId: integer("fallback_id").references((): AnyPgColumn => routes.id, {
      onDelete: "set null",
    }),

    // A human label: a page's title, or a type's plural label. Cosmetic only.
    label: text("label"),

    // The ids from the root down to this row, written by a trigger on insert
    // (see the migration that creates this table). The default only lets an
    // insert omit it. A redirect row's tree_path is '0'.
    treePath: ltree("tree_path").notNull().default(sql`''`),

    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // One row per url per target, whatever its kind. A url lookup (lookupRoute,
    // cleared) uses this directly, so there is no separate index on url_path
    // alone.
    unique("routes_url_target_unique")
      .on(table.urlPath, table.targetType, table.targetId)
      .nullsNotDistinct(),
    // Canonical and fallback rows. `<> 'redirect'` rather than naming both:
    // the migration adding 'fallback' cannot use the new value yet.
    uniqueIndex("routes_canonical_target_idx")
      .on(table.targetType, table.targetId)
      .where(sql`${table.routeType} <> 'redirect'`),
    // Two canonical rows of the SAME target type must never share a url --
    // that would mean two pages of one type answering to one URL. Different
    // target types may still share a url 
    uniqueIndex("routes_canonical_url_idx")
      .on(table.urlPath, table.targetType)
      .where(sql`${table.routeType} <> 'redirect'`),
    // Serves lockBranch's parent lookup and the ref_id fk check. cleared finds
    // a row by url_path (via routes_url_target_unique above) and then looks up
    // ref_id by primary key, so this index is not on that path.
    index("routes_ref_id_idx").on(table.refId),
    index("routes_tree_path_idx").using("gist", table.treePath),
    check(
      "routes_redirect_ref_check",
      sql`${table.routeType} <> 'redirect' or ${table.refId} is not null`
    ),
  ]
);
