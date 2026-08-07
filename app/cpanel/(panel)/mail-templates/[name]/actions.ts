"use server";

import { revalidatePath } from "next/cache";
import { canCurrentUserManageMailTemplates } from "NextPress/guards/sectionGuards";
import {
  resetMailTemplateEdit,
  saveMailTemplateEdit,
  type MailTemplateEdit,
  type MailTemplateEditResult,
} from "NextPress/mail/mailTemplateEdits";

const DENIED = { ok: false, error: "Not allowed." } as const;

export async function saveMailTemplate(
  name: string,
  input: MailTemplateEdit
): Promise<MailTemplateEditResult> {
  // A server action is a public POST; the page's guard does not cover it.
  if (!(await canCurrentUserManageMailTemplates())) return DENIED;

  try {
    const result = await saveMailTemplateEdit(name, input);
    if (result.ok) revalidatePath("/cpanel/mail-templates");
    return result;
  } catch (error) {
    console.error("[nextpress] saveMailTemplate failed", error);
    return { ok: false, error: "Could not save." };
  }
}

export async function resetMailTemplate(
  name: string
): Promise<MailTemplateEditResult> {
  if (!(await canCurrentUserManageMailTemplates())) return DENIED;

  try {
    const result = await resetMailTemplateEdit(name);
    if (result.ok) revalidatePath("/cpanel/mail-templates");
    return result;
  } catch (error) {
    console.error("[nextpress] resetMailTemplate failed", error);
    return { ok: false, error: "Could not reset." };
  }
}
