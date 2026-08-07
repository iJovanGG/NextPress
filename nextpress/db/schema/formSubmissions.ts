import { index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { SubmissionField } from "NextPress/forms/shared/formTypes";
import { user } from "./auth";
import { fileUploads } from "./fileUploads";
import { forms } from "./forms";

// One row per stored submission of a contact form.
export const formSubmissions = pgTable(
  "form_submissions",
  {
    id: serial("id").primaryKey(),

    formId: integer("form_id")
      .notNull()
      .references(() => forms.id, { onDelete: "cascade" }),

    // The signed-in visitor, if any.
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),

    // In the order of the form fields at send time.
    fields: jsonb("fields").$type<SubmissionField[]>().notNull(),

    // The email address the visitor typed, from the confirmation field or else the first email field.
    submittedBy: text("submitted_by"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),

    // Who acknowledged it. A deleted reader leaves readByDate set, so the row stays read.
    readBy: text("read_by").references(() => user.id, { onDelete: "set null" }),

    readByDate: timestamp("read_by_date", { withTimezone: true }),
  },
  (table) => [index("form_submissions_form_created_idx").on(table.formId, table.createdAt, table.id)]
);

// The committed uploads of each submission. A trigger marks an upload `to_be_deleted` when its link is deleted.
export const formSubmissionUploads = pgTable(
  "form_submission_uploads",
  {
    submissionId: integer("submission_id")
      .notNull()
      .references(() => formSubmissions.id, { onDelete: "cascade" }),

    uploadId: uuid("upload_id")
      .notNull()
      .references(() => fileUploads.id, { onDelete: "restrict" }),
  },
  (table) => [primaryKey({ columns: [table.submissionId, table.uploadId] })]
);
