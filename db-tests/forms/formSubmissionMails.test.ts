import nodemailer from "nodemailer";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("NextPress/guards/sectionGuards", () => ({ canCurrentUserManageForms: async () => true }));
vi.mock("NextPress/authentication/currentUser", () => ({ currentUser: async () => undefined }));
vi.mock("NextPress/site-options/siteOptionsCache", () => ({
  getSiteOption: async () => "Site <no-reply@site.test>",
}));

// after() runs a task once the response is sent; here the test decides when.
const scheduled: Array<() => Promise<unknown> | unknown> = [];
let outsideRequestScope = false;
vi.mock("next/server", () => ({
  after: (task: () => unknown) => {
    if (outsideRequestScope) throw new Error("`after` was called outside a request scope.");
    scheduled.push(task as () => Promise<unknown>);
  },
}));

interface SentMail {
  to: { address: string }[];
  replyTo: { address: string }[] | null;
  subject: string;
  text: string;
}

const sent: SentMail[] = [];

// A recipient at this domain makes the transport fail.
const FAILING_DOMAIN = "@fail.test";

vi.mock("NextPress/mail/transport", () => ({
  createMailTransport: () => {
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const send = transport.sendMail.bind(transport) as (message: { to: string | string[] }) => Promise<{ message: string }>;
    (transport as { sendMail: unknown }).sendMail = async (message: { to: string | string[] }) => {
      if ([message.to].flat().some((address) => address.endsWith(FAILING_DOMAIN))) throw new Error("smtp down");
      const info = await send(message);
      sent.push(JSON.parse(info.message));
      return info;
    };
    return transport;
  },
}));

const { saveFormAction } = await import("../../app/cpanel/(panel)/forms/actions");
const { submitForm } = await import("NextPress/forms/actions");
const { purgeAllForms } = await import("NextPress/forms/server/formCache");
const { DEFAULT_FORM_OPTIONS } = await import("NextPress/forms/shared/formOptions");
const { clearMailTemplates } = await import("NextPress/mail/mailCache");
const { notifyMailName } = await import("NextPress/forms/shared/formMailNames");
const { nextpressRegistries } = await import("NextPress/registries/nextpressRegistries");

beforeEach(async () => {
  await truncateAll();
  purgeAllForms();
  clearMailTemplates();
  sent.length = 0;
  scheduled.length = 0;
  outsideRequestScope = false;
});

afterEach(() => {
  nextpressRegistries.mail.unregisterAddon("forms");
  vi.restoreAllMocks();
});

afterAll(closeTestDb);

const FIELDS = [
  { label: "Name", sendInSubmit: true, control: { type: "text", name: "name", default: "" } },
  {
    label: "Email",
    sendInSubmit: true,
    control: { type: "text", name: "email", default: "", inputType: "email" },
  },
  {
    label: "Topics",
    sendInSubmit: true,
    control: {
      type: "toggles",
      name: "topics",
      default: [],
      options: [
        { label: "A", value: "a" },
        { label: "B", value: "b" },
      ],
    },
  },
  { label: "Agree", sendInSubmit: true, control: { type: "boolean", name: "agree", default: false } },
  { label: "Age", sendInSubmit: true, control: { type: "number", name: "age" } },
] as const;

const VALUES = { name: "Ann", email: "ann@example.com", topics: ["a", "b"], agree: true, age: null };

const NOTIFY = { ...DEFAULT_FORM_OPTIONS, sendTo: "office@example.com, boss@example.com" };

async function saveContact(options: object = NOTIFY, fields: readonly unknown[] = FIELDS): Promise<number> {
  const result = await saveFormAction({ title: "Contact us", name: "contact", submitLabel: "Send", fields, options });
  if (!result.ok) throw new Error(result.error);
  return result.form.id;
}

async function submit(formId: number, values: Record<string, unknown> = VALUES, honeypot = "") {
  return submitForm({ formId, values, honeypot });
}

async function runScheduled(): Promise<void> {
  for (const task of scheduled.splice(0)) await task();
}

test("the response does not wait for the mails", async () => {
  const id = await saveContact();

  const result = await submit(id);

  expect(result).toEqual({ ok: true });
  expect(sent).toEqual([]);
  await runScheduled();
  expect(sent).toHaveLength(1);
});

test("the notify mail goes to every send-to address with the values", async () => {
  const id = await saveContact();

  await submit(id);
  await runScheduled();

  const [mail] = sent;
  expect(mail.to.map((address) => address.address)).toEqual(["office@example.com", "boss@example.com"]);
  expect(mail.subject).toBe("New message: Contact us");
  expect(mail.text).toBe(
    'A visitor sent the form "Contact us".\n\nName: Ann\nEmail: ann@example.com\nTopics: A, B\nAgree: Yes\nAge: '
  );
});

test("a field named like an Object property is empty when the submission lacks it", async () => {
  const hidden = {
    ...FIELDS[0],
    label: "Constructor",
    sendInSubmit: false,
    control: { ...FIELDS[0].control, name: "constructor" },
  };
  const id = await saveContact(NOTIFY, [...FIELDS, hidden]);
  const html = "<p>{{constructor}}</p>";
  await rawTestSql`insert into mail_templates (name, label, description, subject, html_content, text_content)
    values (${notifyMailName(id)}, 'x', '', 'S', ${html}, 'T{{constructor}}')`;
  clearMailTemplates();

  await submit(id);
  await runScheduled();

  expect(sent[0].text).toBe("T");
});

test("a select or radio value shows as its option label", async () => {
  const options = [
    { label: "Sales", value: "s" },
    { label: "Support", value: "p" },
  ];
  const fields = [
    { ...FIELDS[0], label: "Team", control: { type: "radio", name: "team", default: "s", options } },
    {
      ...FIELDS[0],
      label: "Areas",
      control: { type: "select", name: "areas", default: [], multiple: true, options },
    },
  ];
  const id = await saveContact(NOTIFY, fields);

  await submit(id, { team: "p", areas: ["s", "p"] });
  await runScheduled();

  expect(sent[0].text).toContain("Team: Support\nAreas: Sales, Support");
});

test("a hidden field is in the notify mail and not in the confirmation copy", async () => {
  const hidden = { control: { type: "hidden", name: "campaign", default: "" } };
  const options = { ...NOTIFY, sendConfirmation: true, confirmationField: "email" };
  const id = await saveContact(options, [FIELDS[1], hidden]);

  await submit(id, { email: "ann@example.com", campaign: "spring" });
  await runScheduled();

  const notify = sent.find((mail) => mail.subject.startsWith("New message"));
  const confirmation = sent.find((mail) => mail.subject.startsWith("We received"));
  expect(notify?.text).toContain("campaign: spring");
  expect(confirmation?.text).not.toContain("spring");
});

test("a submit outside a request scope still sends the mails and succeeds", async () => {
  const id = await saveContact();
  outsideRequestScope = true;

  const result = await submit(id);

  expect(result).toEqual({ ok: true });
  await vi.waitFor(() => expect(sent).toHaveLength(1));
});

test("a boolean that is off shows as No", async () => {
  const id = await saveContact();

  await submit(id, { ...VALUES, agree: false });
  await runScheduled();

  expect(sent[0].text).toContain("Agree: No");
});

test("the Reply-To is the confirmation field when the visitor filled it in", async () => {
  const fields = [
    { ...FIELDS[1], label: "Work", control: { ...FIELDS[1].control, name: "work_email" } },
    FIELDS[1],
  ];
  const options = { ...NOTIFY, sendConfirmation: true, confirmationField: "email" };
  const id = await saveContact(options, fields);

  await submit(id, { work_email: "work@example.com", email: "ann@example.com" });
  await runScheduled();

  const notify = sent.find((mail) => mail.subject.startsWith("New message"));
  expect(notify?.replyTo?.map((address) => address.address)).toEqual(["ann@example.com"]);
});

test("the Reply-To falls back to the first email field with a value", async () => {
  const id = await saveContact();

  await submit(id);
  await runScheduled();

  expect(sent[0].replyTo?.map((address) => address.address)).toEqual(["ann@example.com"]);
});

test("a visitor with no email gives the notify mail no Reply-To", async () => {
  const id = await saveContact();

  await submit(id, { ...VALUES, email: "" });
  await runScheduled();

  expect(sent[0].replyTo).toBeFalsy();
});

test("the confirmation mail goes to the visitor with a copy of the values", async () => {
  const options = { ...DEFAULT_FORM_OPTIONS, sendConfirmation: true, confirmationField: "email" };
  const id = await saveContact(options);

  await submit(id);
  await runScheduled();

  expect(sent).toHaveLength(1);
  expect(sent[0].to.map((address) => address.address)).toEqual(["ann@example.com"]);
  expect(sent[0].subject).toBe("We received your message");
  expect(sent[0].text).toContain("Name: Ann");
});

test("an empty confirmation address skips the confirmation without an error", async () => {
  const options = { ...DEFAULT_FORM_OPTIONS, sendConfirmation: true, confirmationField: "email" };
  const id = await saveContact(options);
  const error = vi.spyOn(console, "error").mockImplementation(() => {});

  await submit(id, { ...VALUES, email: "" });
  await runScheduled();

  expect(sent).toEqual([]);
  expect(error).not.toHaveBeenCalled();
});

test("a failed notify mail still sends the confirmation, keeps the entry and logs", async () => {
  const options = { ...NOTIFY, sendTo: `office${FAILING_DOMAIN}`, sendConfirmation: true, confirmationField: "email" };
  const id = await saveContact(options);
  const error = vi.spyOn(console, "error").mockImplementation(() => {});

  const result = await submit(id);
  await runScheduled();

  expect(result).toEqual({ ok: true });
  expect(sent.map((mail) => mail.subject)).toEqual(["We received your message"]);
  const [entries] = await rawTestSql`select count(*)::int as count from form_submissions where form_id = ${id}`;
  expect(entries.count).toBe(1);
  expect(error).toHaveBeenCalledTimes(1);
  expect(String(error.mock.calls[0][0])).toContain(notifyMailName(id));
});

test("a form with no send-to address sends no notify mail", async () => {
  const id = await saveContact(DEFAULT_FORM_OPTIONS);

  await submit(id);
  await runScheduled();

  expect(sent).toEqual([]);
});

test("a filled honeypot sends no mail", async () => {
  const id = await saveContact();
  vi.spyOn(console, "warn").mockImplementation(() => {});

  await submit(id, VALUES, "bot");
  await runScheduled();

  expect(sent).toEqual([]);
});

test("a custom form sends no mail", async () => {
  const options = { ...NOTIFY, type: "custom", targetUrl: "/api/x" };
  const id = await saveContact(options);

  await submit(id);
  await runScheduled();

  expect(scheduled).toEqual([]);
  expect(sent).toEqual([]);
});

test("the notify mail shows a datetime value in the site format and time zone", async () => {
  const fields = [{ label: "Start", sendInSubmit: true, control: { type: "datetime", name: "start" } }];
  const id = await saveContact(NOTIFY, fields);

  await submitForm({ formId: id, values: { start: "2026-11-26T15:00" }, honeypot: "", timeZone: "Europe/Berlin" });
  await runScheduled();

  expect(sent[0].text).toContain("Start: 26/11/2026 14:00");
});
