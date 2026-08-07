import type { StoredFormField } from "NextPress/forms/shared/formTypes";
import { DEFAULT_FORM_OPTIONS, type FormOptions } from "NextPress/forms/shared/formOptions";
import { jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// One row per form. A save replaces the whole row, so the ordered field list
// is one jsonb column and never a table of its own.
export const forms = pgTable("forms", {
  id: serial("id").primaryKey(),

  title: text("title").notNull(),

  // The key code finds the form by. It follows the field name rule.
  name: text("name").notNull().unique(),

  submitLabel: text("submit_label").notNull(),

  fields: jsonb("fields").$type<StoredFormField[]>().notNull().default([]),

  options: jsonb("options").$type<FormOptions>().notNull().default(DEFAULT_FORM_OPTIONS),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),

  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type FormRow = typeof forms.$inferSelect;
export type NewFormRow = typeof forms.$inferInsert;
