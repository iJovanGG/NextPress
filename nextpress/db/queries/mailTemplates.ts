import { eq, inArray } from "drizzle-orm";
import { db, type DbExecutor } from "../client";
import {
  mailTemplates,
  type MailTemplate,
  type NewMailTemplate,
} from "../schema/mailTemplates";
import type { EditedMailTemplate } from "NextPress/mail/types";

function toEditedMailTemplate(row: MailTemplate): EditedMailTemplate {
  const { name, label, description, subject, htmlContent, textContent } = row;
  return { name, label, description, subject, htmlContent, textContent };
}

export async function findMailTemplate(
  name: string
): Promise<EditedMailTemplate | undefined> {
  const [row] = await db
    .select()
    .from(mailTemplates)
    .where(eq(mailTemplates.name, name))
    .limit(1);

  return row && toEditedMailTemplate(row);
}

export async function findMailTemplates(names: string[]): Promise<EditedMailTemplate[]> {
  if (names.length === 0) return [];

  const rows = await db
    .select()
    .from(mailTemplates)
    .where(inArray(mailTemplates.name, names));
  return rows.map(toEditedMailTemplate);
}

export async function upsertMailTemplate(
  template: Omit<NewMailTemplate, "createdAt" | "updatedAt">,
  executor: DbExecutor = db
): Promise<EditedMailTemplate> {
  const now = new Date();

  const [saved] = await executor
    .insert(mailTemplates)
    .values({ ...template, updatedAt: now })
    .onConflictDoUpdate({
      target: mailTemplates.name,
      set: {
        label: template.label,
        description: template.description,
        subject: template.subject,
        htmlContent: template.htmlContent,
        textContent: template.textContent,
        updatedAt: now,
      },
    })
    .returning();

  return toEditedMailTemplate(saved);
}

export async function deleteMailTemplates(names: string[], executor: DbExecutor = db): Promise<void> {
  await executor.delete(mailTemplates).where(inArray(mailTemplates.name, names));
}

export async function deleteMailTemplate(name: string, executor: DbExecutor = db): Promise<void> {
  await deleteMailTemplates([name], executor);
}
