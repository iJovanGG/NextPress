import { sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import type { RegionContent } from "NextPress/documents/regions";
import type { StyleMap } from "NextPress/documents/styleMap";
import { user } from "./auth";
import {
  CORE_PAGE_TYPE,
  type PageMeta,
} from "NextPress/registries/types/pageTypes";
import { SLUG_MAX_LENGTH } from "./slugLimits";
import { routes } from "./routes";

export { SLUG_INPUT_MAX_LENGTH, SLUG_MAX_LENGTH, SLUG_SUFFIX_RESERVE } from "./slugLimits";

export const pageStatuses = ["draft", "published", "trash"] as const;
export type PageStatus = (typeof pageStatuses)[number];

export const pageStatusEnum = pgEnum("page_status", pageStatuses);

export const pages = pgTable(
  "pages",
  {
    id: serial("id").primaryKey(),

    // The public URL segment and the builder's page identifier. Bare: a type's
    // own slug prefixes it at render time, so two types may each hold a page
    // slugged "index" -- see the unique index below.
    slug: varchar("slug", { length: SLUG_MAX_LENGTH }).notNull(),

    title: text("title").notNull().default(""),

    status: pageStatusEnum("status").notNull().default("draft"),

    // The declared type's name, not a foreign key: the registry is the
    // inventory. An undeclared type means its addon is inactive, which hides
    // the page rather than dropping the row.
    pageType: text("page_type").notNull().default(CORE_PAGE_TYPE),

    // The regions' contents, never the composed tree -- composition happens at
    // render time. See RegionContent for the shape.
    content: jsonb("content").notNull().default([]).$type<RegionContent>(),

    // DERIVED from content: the distinct elementIds the tree uses, so a page
    // can emit script tags for only the plugins it actually needs instead of
    // every registered element. Denormalised on purpose -- it is required
    // before the tree is walked, to build the document head. Always written by
    // the save path from `content`; never edited on its own, or the two drift.
    elements: jsonb("elements").notNull().default([]).$type<string[]>(),

    // The page type's option values, keyed by declaring addon. Keys an addon
    // no longer declares are left untouched rather than pruned, so a
    // deactivation loses nothing.
    meta: jsonb("meta").notNull().default({}).$type<PageMeta>(),

    // The Style and Advanced tab values, kept out of `content`. The save makes the page's
    // CSS file from them, so the public render never selects this column.
    styleSettings: jsonb("style_settings").notNull().default({}).$type<StyleMap>(),

    // The role this page holds, such as "home". A name no registry declares is
    // kept: its addon may be inactive.
    specialType: text("special_type"),

    // The page's canonical route, not its fallback. Null on a row not saved since this column was added.
    routeId: integer("route_id").references(() => routes.id, { onDelete: "set null" }),

    authorId: text("author_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),

    // The first time the page became published; kept through draft
    // and trash. Millisecond precision, so a Date round-trips exactly.
    publishedAt: timestamp("published_at", { withTimezone: true, precision: 3 }),

    // When the page was trashed, never why or from what. Written and cleared
    // with `status` and never on its own: status decides whether a page is in
    // the trash, this only orders it there. Restoring clears both and lands on
    // draft, so a restored page cannot republish itself.
    deletedAt: timestamp("deleted_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("pages_status_idx").on(table.status),
    // The public lookups, newest first. Partial on a literal status, so a query must write it as a literal.
    index("pages_published_idx")
      .on(table.publishedAt, table.id)
      .where(sql`${table.status} = 'published'`),
    index("pages_type_published_idx")
      .on(table.pageType, table.publishedAt, table.id)
      .where(sql`${table.status} = 'published'`),
    index("pages_title_trgm_idx").using("gin", table.title.op("gin_trgm_ops")),
    // The admin table of one page type, newest change first.
    index("pages_type_updated_idx").on(table.pageType, table.updatedAt),
    // Unique per type, since the type's prefix keeps URLs apart. A trashed page
    // frees its slug; restorePages suffixes it if it was taken meanwhile.
    uniqueIndex("pages_type_slug_idx")
      .on(table.pageType, table.slug)
      .where(sql`${table.status} <> 'trash'`),
    uniqueIndex("pages_special_type_idx")
      .on(table.specialType)
      .where(sql`${table.specialType} is not null`),
  ]
);

// A row without the style map, which only the builder reads.
export type Page = Omit<typeof pages.$inferSelect, "styleSettings">;
export type NewPage = typeof pages.$inferInsert;
