import { sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  varchar,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { ltree, routes } from "./routes";
import { SLUG_MAX_LENGTH } from "./slugLimits";

// One row per term, e.g. the "News" category. The taxonomy itself lives in
// the registry, so the taxonomy column has no foreign key.
export const terms = pgTable(
  "terms",
  {
    id: serial("id").primaryKey(),

    taxonomy: text("taxonomy").notNull(),

    // Restrict: a delete moves the children up first (deleteTerm).
    parentId: integer("parent_id").references((): AnyPgColumn => terms.id, {
      onDelete: "restrict",
    }),

    // The ids from the root down to this row, set by a trigger on insert (see
    // the migration that creates this table).
    treePath: ltree("tree_path").notNull().default(sql`''`),

    title: text("title").notNull(),

    // The term's own segment; a routable taxonomy's url is {taxonomy slug}/{slug}.
    slug: varchar("slug", { length: SLUG_MAX_LENGTH }).notNull(),

    // The term's canonical route. Null on a row not saved since this column was added.
    routeId: integer("route_id").references(() => routes.id, { onDelete: "set null" }),

    termOptions: jsonb("term_options")
      .notNull()
      .default({})
      .$type<Record<string, unknown>>(),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("terms_taxonomy_slug_unique").on(table.taxonomy, table.slug),
    index("terms_parent_id_idx").on(table.parentId),
    index("terms_taxonomy_tree_idx").on(table.taxonomy, table.treePath),
    index("terms_tree_path_idx").using("gist", table.treePath),
    index("terms_term_options_idx").using("gin", table.termOptions),
  ]
);

export type TermRow = typeof terms.$inferSelect;
