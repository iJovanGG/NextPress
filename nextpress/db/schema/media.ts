import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { user } from "./auth";

// A row is written before the browser uploads and confirmed after, because the
// server never sees the bytes and so cannot know the object landed. A "pending"
// row that stays pending is an abandoned upload; "failed" is one the server
// verified and rejected, kept without its objects so the reason survives.
export const mediaStatuses = ["pending", "ready", "failed"] as const;
export type MediaStatus = (typeof mediaStatuses)[number];

export const mediaStatusEnum = pgEnum("media_status", mediaStatuses);

// A derivative generated from the uploaded file. Keyed by label rather than
// listed, so a type with no derivatives is `{}` and one gained later is a new
// key -- never a change of shape. Dimensions are optional because a derivative
// of a non-image (a pdf poster, say) may not have them.
export interface MediaVariant {
  key: string;
  mimeType: string;
  size: number;
  width?: number;
  height?: number;
}

export type MediaVariants = Record<string, MediaVariant>;

export const media = pgTable(
  "media",
  {
    id: serial("id").primaryKey(),

    // The R2 object key. Unique because it is what the object resolves by, and
    // always built server-side -- never from the uploaded filename.
    key: text("key").notNull().unique(),

    // The name the file was uploaded under, kept for display only.
    filename: text("filename").notNull(),

    mimeType: text("mime_type").notNull(),

    size: integer("size").notNull(),

    // Null until something reads the image; nothing populates these yet.
    width: integer("width"),
    height: integer("height"),

    alt: text("alt"),

    // The target is named through AnyPgColumn rather than imported: auth.ts
    // already imports this file for user.profileImageId, and importing it back
    // leaves drizzle unable to infer either table.
    userId: text("user_id").references((): AnyPgColumn => user.id, {
      onDelete: "restrict",
    }),

    status: mediaStatusEnum("status").notNull().default("pending"),

    // Derivatives only -- the canonical object is the `key` column above, so a
    // file with no derivatives stores `{}` rather than describing itself twice.
    variants: jsonb("variants").$type<MediaVariants>().notNull().default({}),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // Serves every library listing: equality on status, IN on mime_type, and
    // created_at already in sort order. Putting mime_type before created_at
    // forfeits that ordering, because an IN list is not an equality condition.
    //
    // nullsFirst is not cosmetic: `ORDER BY created_at DESC` means DESC NULLS
    // FIRST, and an index built NULLS LAST is a different ordering that the
    // planner cannot use -- it scans the whole index and sorts anyway.
    index("media_status_created_mime_idx").on(
      table.status,
      table.createdAt.desc().nullsFirst(),
      table.mimeType
    ),
    index("media_user_id_idx").on(table.userId),
    index("media_filename_trgm_idx").using("gin", table.filename.op("gin_trgm_ops")),
  ]
);

export type Media = typeof media.$inferSelect;
export type NewMedia = typeof media.$inferInsert;
