import { listForms, listFormsByIds, type StoredForm } from "NextPress/db/queries/forms";
import type { MailTemplateDeclaration } from "NextPress/mail/types";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import {
  confirmationMailName,
  formMailNames,
  hasConfirmationMail,
  hasNotifyMail,
  notifyMailName,
} from "../shared/formMailNames";
import { RESERVED_FIELD_NAMES } from "../shared/formTypes";

// Server only: the mail code must stay out of client and shared modules.

const FORM_MAIL_OWNER = "forms";

// A form saved before the field name rule may have a name with "." or "-", which a {{token}} cannot hold.
const TOKEN_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

// The field names a template can use as a token, then the two fixed tokens.
function formMailFields(form: StoredForm): string[] {
  const names = form.fields.map((field) => field.control.name).filter((name) => TOKEN_NAME.test(name));
  const own = names.filter((name) => !RESERVED_FIELD_NAMES.includes(name));
  return [...own, ...RESERVED_FIELD_NAMES];
}

const VALUES_HTML = '<div style="white-space: pre-line">{{fields}}</div>';

function notifyDeclaration(form: StoredForm): MailTemplateDeclaration {
  return {
    name: notifyMailName(form.id),
    owner: FORM_MAIL_OWNER,
    label: `${form.title}: notify`,
    description: "Sent to the send-to addresses of the form after each submission.",
    mailFields: formMailFields(form),
    defaultSubject: "New message: {{formTitle}}",
    defaultContent: {
      html: `<p>A visitor sent the form "{{formTitle}}".</p>${VALUES_HTML}`,
      text: 'A visitor sent the form "{{formTitle}}".\n\n{{fields}}',
    },
  };
}

function confirmationDeclaration(form: StoredForm): MailTemplateDeclaration {
  return {
    name: confirmationMailName(form.id),
    owner: FORM_MAIL_OWNER,
    label: `${form.title}: confirmation`,
    description: "Sent to the visitor after a submission, with a copy of the values.",
    mailFields: formMailFields(form),
    defaultSubject: "We received your message",
    defaultContent: {
      html: `<p>Thank you. We received your message.</p>${VALUES_HTML}`,
      text: "Thank you. We received your message.\n\n{{fields}}",
    },
  };
}

// None for a custom form, a notify mail when the form has a send-to address,
// a confirmation mail when the toggle is on.
function formMailDeclarations(form: StoredForm): MailTemplateDeclaration[] {
  const declarations: MailTemplateDeclaration[] = [];
  if (hasNotifyMail(form.options)) declarations.push(notifyDeclaration(form));
  if (hasConfirmationMail(form.options)) declarations.push(confirmationDeclaration(form));
  return declarations;
}

// The registry afterwards holds exactly the templates the form has now.
function syncFormMails(form: StoredForm): void {
  nextpressRegistries.mail.replaceOwned(FORM_MAIL_OWNER, formMailNames(form.id), formMailDeclarations(form));
}

function removeFormMails(formId: number): void {
  nextpressRegistries.mail.replaceOwned(FORM_MAIL_OWNER, formMailNames(formId), []);
}

// The forms with these ids, as another instance changed them. An id with no
// form was deleted.
export async function syncFormMailsOf(formIds: number[]): Promise<void> {
  const forms = await listFormsByIds(formIds);

  for (const formId of formIds) {
    const form = forms.find((candidate) => candidate.id === formId);
    if (form) syncFormMails(form);
    else removeFormMails(formId);
  }
}

// Every form, for events that were missed. Nothing awaits between the drop and
// the sync, so no send sees the registry without its form mails.
export async function resyncFormMails(): Promise<void> {
  const forms = await listForms();

  nextpressRegistries.mail.unregisterAddon(FORM_MAIL_OWNER);
  for (const form of forms) syncFormMails(form);
}

// A failed read leaves the site without form mails, not without a server.
export async function loadFormMails(): Promise<void> {
  try {
    await resyncFormMails();
  } catch (error) {
    console.error("[nextpress] forms: the form mail templates could not be loaded", error);
  }
}
