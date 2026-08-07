import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { media, type MediaVariants } from "./media";

// A delete of a submission marks its committed uploads `to_be_deleted`, and the sweep removes their files.
export const fileUploadStatuses = ["pending", "ready", "failed", "committed", "to_be_deleted", "deleted"] as const;
export type FileUploadStatus = (typeof fileUploadStatuses)[number];

export const fileUploadStatusEnum = pgEnum("file_upload_status", fileUploadStatuses);

export const fileUploadVisibilities = ["public", "private"] as const;
export type FileUploadVisibility = (typeof fileUploadVisibilities)[number];

export const fileUploadVisibilityEnum = pgEnum("file_upload_visibility", fileUploadVisibilities);

// The file data before the verifier reports `ready`.
export interface PendingFileData {
  name: string;
}

export interface UploadFileData {
  name: string;
  mimeType: string;
  size: number;
  key: string;
  width?: number;
  height?: number;
  variants?: MediaVariants;
}

// One row for each upload, whatever it is for. The id is the upload id that the
// browser, the worker and the confirmation cache use.
export const fileUploads = pgTable(
  "file_uploads",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    // Null for an upload that has no media record.
    mediaId: integer("media_id").references(() => media.id, { onDelete: "cascade" }),

    // The object key that the upload request chose. A verifier can store the file
    // under another name, so only its folder is stable.
    key: text("key").notNull(),

    status: fileUploadStatusEnum("status").notNull().default("pending"),

    visibility: fileUploadVisibilityEnum("visibility").notNull().default("public"),

    // What the upload is for: `media`, `form`, or a type that an addon chooses.
    uploadType: text("upload_type").notNull(),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),

    // The commit deadline of a `ready` upload. Null for a media upload, which never expires.
    validUntil: timestamp("valid_until", { withTimezone: true }),

    // The control an upload belongs to, for example `jobs:cv`. Null for a media upload.
    scope: text("scope"),

    // Null for a media upload, whose data lives in the media record.
    fileData: jsonb("file_data").$type<PendingFileData | UploadFileData>(),
  },
  (table) => [
    index("file_uploads_pending_created_at_idx")
      .on(table.createdAt)
      .where(sql`status = 'pending'`),
    index("file_uploads_media_id_idx").on(table.mediaId),
    index("file_uploads_ready_valid_until_idx")
      .on(table.validUntil)
      .where(sql`status = 'ready'`),
    index("file_uploads_to_be_deleted_created_at_idx")
      .on(table.createdAt)
      .where(sql`status = 'to_be_deleted'`),
    check("file_uploads_owner_or_deadline", sql`${table.mediaId} IS NOT NULL OR ${table.validUntil} IS NOT NULL`),
  ]
);
