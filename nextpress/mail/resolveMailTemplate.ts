import type {
  EditedMailTemplate,
  MailTemplateDeclaration,
  ResolvedMailTemplate,
} from "./types";

// The edited copy wins whole: it is a full copy, never a per-field override.
export function resolveMailTemplate(
  declaration: MailTemplateDeclaration,
  edited: EditedMailTemplate | undefined
): ResolvedMailTemplate {
  const { name, owner, mailFields } = declaration;

  if (!edited) {
    return {
      name,
      owner,
      mailFields,
      label: declaration.label,
      description: declaration.description,
      subject: declaration.defaultSubject,
      content: declaration.defaultContent,
      edited: false,
    };
  }

  return {
    name,
    owner,
    mailFields,
    label: edited.label,
    description: edited.description,
    subject: edited.subject,
    content: { html: edited.htmlContent, text: edited.textContent },
    edited: true,
  };
}
