import { db } from "NextPress/db/client";
import {
  deleteMailTemplate,
  upsertMailTemplate,
} from "NextPress/db/queries/mailTemplates";
import { setMailTemplate } from "./mailCache";
import { recordMailTemplateInvalidation } from "./mailInvalidationNotify";
import { undeclaredTokens } from "./renderMail";
import { resolveMailTemplate } from "./resolveMailTemplate";
import type { ResolvedMailTemplate } from "./types";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export interface MailTemplateEdit {
  label: string;
  description: string;
  subject: string;
  html: string;
  text: string;
}

export type MailTemplateEditResult =
  | { ok: true; template: ResolvedMailTemplate }
  | { ok: false; error: string };

function isString(value: unknown): value is string {
  return typeof value === "string";
}

// The input crosses a server action boundary, so every field is checked here.
export async function saveMailTemplateEdit(
  name: string,
  input: MailTemplateEdit
): Promise<MailTemplateEditResult> {
  const declaration = nextpressRegistries.mail.get(name);
  if (!declaration) return { ok: false, error: `Unknown mail "${name}".` };

  const { label, description, subject, html, text } = input;
  if (![label, description, subject, html, text].every(isString)) {
    return { ok: false, error: "Every field must be text." };
  }
  if (label.trim() === "") return { ok: false, error: "Label is required." };
  if (subject.trim() === "") return { ok: false, error: "Subject is required." };
  if (html.trim() === "") return { ok: false, error: "HTML content is required." };

  const unknown = undeclaredTokens(declaration.mailFields, subject, html, text);
  if (unknown.length > 0) {
    const tokens = unknown.map((token) => `{{${token}}}`).join(", ");
    return { ok: false, error: `Not a field of this mail: ${tokens}` };
  }

  const saved = await db.transaction(async (tx) => {
    const stored = await upsertMailTemplate(
      { name, label, description, subject, htmlContent: html, textContent: text },
      tx
    );
    await recordMailTemplateInvalidation(tx, [name]);
    return stored;
  });

  const template = resolveMailTemplate(declaration, saved);
  setMailTemplate(name, template);
  return { ok: true, template };
}

export async function resetMailTemplateEdit(
  name: string
): Promise<MailTemplateEditResult> {
  const declaration = nextpressRegistries.mail.get(name);
  if (!declaration) return { ok: false, error: `Unknown mail "${name}".` };

  await db.transaction(async (tx) => {
    await deleteMailTemplate(name, tx);
    await recordMailTemplateInvalidation(tx, [name]);
  });

  const template = resolveMailTemplate(declaration, undefined);
  setMailTemplate(name, template);
  return { ok: true, template };
}
