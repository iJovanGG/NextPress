import {
  index,
  integer,
  numeric,
  pgTable,
  serial,
  unique,
} from "drizzle-orm/pg-core";
import { pages } from "./pages";
import { terms } from "./terms";

// Which terms a page belongs to.
export const pageTerms = pgTable(
  "page_terms",
  {
    id: serial("id").primaryKey(),

    pageId: integer("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),

    termId: integer("term_id")
      .notNull()
      .references(() => terms.id, { onDelete: "cascade" }),

    // The page's place in the term's own list. A new row takes the term's
    // largest value plus one; numeric, so a value between two always exists.
    sortOrder: numeric("sort_order").notNull(),
  },
  (table) => [
    unique("page_terms_page_term_unique").on(table.pageId, table.termId),
    index("page_terms_term_order_idx").on(table.termId, table.sortOrder, table.pageId),
  ]
);

export type PageTermRow = typeof pageTerms.$inferSelect;
