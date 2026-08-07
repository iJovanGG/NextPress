import { after } from "next/server";
import type { SelectOption } from "NextPress/components/input-controls/types";
import type { StoredForm } from "NextPress/db/queries/forms";
import { getMailTemplate } from "NextPress/mail/mailCache";
import { nextpressMail } from "NextPress/mail/nextpressMail";
import { siteUrl } from "NextPress/head/siteUrl";
import { publicUrl } from "NextPress/media/config";
import { formatDateTimeWith } from "NextPress/helpers/siteDateFormat";
import { getSiteDateSettings } from "NextPress/site-options/siteDateFormat";
import { confirmationMailName, notifyMailName } from "../shared/formMailNames";
import { isEmailField } from "../shared/formOptions";
import { privateFileRoute } from "../shared/privateFileRoute";
import { isFileField, storedFilesOf, type StoredFormControl, type StoredFormField, type StoredFile } from "../shared/formTypes";

// Server only: the mail code must stay out of client and shared modules.

type Values = Record<string, unknown>;

// The text of one committed file of a file field.
type ShowFile = (file: StoredFile) => string;

// One mail to send: the lines of `{{fields}}` come from `shownFields`.
interface MailSend {
  mailName: string;
  to: string[];
  replyTo: string | undefined;
  shownFields: readonly StoredFormField[];
  showFile: ShowFile;
}

function optionsOf(control: StoredFormControl): readonly SelectOption[] {
  return "options" in control ? control.options : [];
}

function labelOf(options: readonly SelectOption[], value: string): string {
  return options.find((option) => option.value === value)?.label ?? value;
}

function valueText(field: StoredFormField, value: unknown): string {
  const options = optionsOf(field.control);

  if (Array.isArray(value)) return value.map((item) => labelOf(options, String(item))).join(", ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value === undefined || value === null) return "";
  return labelOf(options, String(value));
}

function fieldText(field: StoredFormField, values: Values, showFile: ShowFile): string {
  if (!Object.hasOwn(values, field.control.name)) return "";
  if (isFileField(field)) return storedFilesOf(field, values).map(showFile).join(", ");
  return valueText(field, values[field.control.name]);
}

// One "Label: value" line for each field the submission carries, in form order.
function fieldLines(fields: readonly StoredFormField[], values: Values, showFile: ShowFile): string {
  return fields
    .filter((field) => Object.hasOwn(values, field.control.name))
    .map((field) => `${field.label ?? field.control.name}: ${fieldText(field, values, showFile)}`)
    .join("\n");
}

// A token the form has no field for, such as one left in an edited copy, is empty.
function namedFieldText(form: StoredForm, values: Values, name: string, showFile: ShowFile): string {
  const field = form.fields.find((candidate) => candidate.control.name === name);
  return field ? fieldText(field, values, showFile) : "";
}

// The params a template declares and no others, so a send never trips on a template another instance changed.
function paramsOf(mailFields: string[], form: StoredForm, values: Values, send: MailSend): Record<string, string> {
  const fixed: Record<string, string> = { fields: fieldLines(send.shownFields, values, send.showFile), formTitle: form.title };
  const params: Record<string, string> = {};

  for (const name of mailFields) {
    if (Object.hasOwn(fixed, name)) params[name] = fixed[name];
    else params[name] = namedFieldText(form, values, name, send.showFile);
  }

  return params;
}

function filledText(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function filledEmail(field: StoredFormField | undefined, values: Values): string | undefined {
  if (!field || !isEmailField(field)) return undefined;
  return filledText(values[field.control.name]);
}

function confirmationFieldOf(form: StoredForm): StoredFormField | undefined {
  return form.fields.find((field) => field.control.name === form.options.confirmationField);
}

// The confirmation field when the visitor filled it in, else the first email field with a value.
function replyToOf(form: StoredForm, values: Values): string | undefined {
  const preferred = filledEmail(confirmationFieldOf(form), values);
  if (preferred) return preferred;

  for (const field of form.fields) {
    const address = filledEmail(field, values);
    if (address) return address;
  }
  return undefined;
}

function sendToAddresses(form: StoredForm): string[] {
  return form.options.sendTo
    .split(",")
    .map((address) => address.trim())
    .filter((address) => address !== "");
}

// A datetime value is stored as a UTC instant. A mail shows it in the site format and time zone.
async function withShownDatetimes(form: StoredForm, values: Values): Promise<Values> {
  const settings = await getSiteDateSettings();
  const shown = { ...values };

  for (const field of form.fields.filter((candidate) => candidate.control.type === "datetime")) {
    const stored = shown[field.control.name];
    const text = typeof stored === "string" ? formatDateTimeWith(settings, stored) : "";
    if (text !== "") shown[field.control.name] = text;
  }
  return shown;
}

async function sendMail(form: StoredForm, values: Values, send: MailSend): Promise<void> {
  const { mailName, to, replyTo } = send;

  try {
    const template = await getMailTemplate(mailName);
    if (!template) throw new Error(`Unknown mail "${mailName}"`);

    const shownValues = await withShownDatetimes(form, values);
    const params = paramsOf(template.mailFields, form, shownValues, send);
    await nextpressMail({ mailName, to, replyTo, params });
  } catch (error) {
    console.error(`[nextpress] forms: mail "${mailName}" of "${form.name}" (id ${form.id}) was not sent`, error);
  }
}

// A private file links to the cpanel route, with the site URL in front because a mail has no site around it.
// Without the site URL the mail names the file only.
function fileWithLink(file: StoredFile): string {
  if (!file.private) return `${file.name} (${publicUrl(file.key)})`;

  const origin = siteUrl();
  return origin ? `${file.name} (${origin}${privateFileRoute(file.uploadId)})` : file.name;
}

function fileName(file: StoredFile): string {
  return file.name;
}

async function sendNotify(form: StoredForm, values: Values): Promise<void> {
  const to = sendToAddresses(form);
  if (to.length === 0) return;

  const mailName = notifyMailName(form.id);
  const replyTo = replyToOf(form, values);
  await sendMail(form, values, { mailName, to, replyTo, shownFields: form.fields, showFile: fileWithLink });
}

// The visitor's copy leaves out hidden fields: the visitor never saw them. It names
// the files without links, so a forwarded copy does not spread them.
async function sendConfirmation(form: StoredForm, values: Values): Promise<void> {
  if (!form.options.sendConfirmation) return;

  const address = filledEmail(confirmationFieldOf(form), values);
  if (!address) return;

  const mailName = confirmationMailName(form.id);
  const shownFields = form.fields.filter((field) => field.control.type !== "hidden");
  await sendMail(form, values, { mailName, to: [address], replyTo: undefined, shownFields, showFile: fileName });
}

// Each send catches its own error, so one failure never stops the other.
async function sendFormMails(form: StoredForm, values: Values): Promise<void> {
  await Promise.all([sendNotify(form, values), sendConfirmation(form, values)]);
}

// After the response, so the visitor does not wait for the mail server. A call outside a
// request scope, such as a script, sends at once.
export function scheduleFormMails(form: StoredForm, values: Values): void {
  try {
    after(() => sendFormMails(form, values));
  } catch {
    void sendFormMails(form, values);
  }
}
