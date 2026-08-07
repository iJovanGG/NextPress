import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

// An admin's edited copy of a declared mail, never the inventory: the mail
// registry decides what exists. A row is a full copy, so it hides later changes
// to the declared defaults until it is reset. A row whose name nothing declares
// is kept so a reactivated addon finds its edits again.
export const mailTemplates = pgTable("mail_templates", {
  // The registry key, e.g. "core:welcome". Never appears in an update's SET.
  name: text("name").primaryKey(),
  label: text("label").notNull(),
  description: text("description").notNull(),
  subject: text("subject").notNull(),
  htmlContent: text("html_content").notNull(),
  textContent: text("text_content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type MailTemplate = typeof mailTemplates.$inferSelect;
export type NewMailTemplate = typeof mailTemplates.$inferInsert;
