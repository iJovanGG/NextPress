import nodemailer, { type SentMessageInfo } from "nodemailer";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { EditedMailTemplate } from "NextPress/mail/types";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

const findMailTemplate = vi.fn<(name: string) => Promise<EditedMailTemplate | undefined>>();
const getSiteOption = vi.fn();
const createMailTransport = vi.fn();

vi.mock("NextPress/db/queries/mailTemplates", () => ({
  findMailTemplate: (name: string) => findMailTemplate(name),
}));
vi.mock("NextPress/site-options/siteOptionsCache", () => ({
  getSiteOption: (...args: unknown[]) => getSiteOption(...args),
}));
vi.mock("NextPress/mail/transport", () => ({
  createMailTransport: (timeoutMs: number) => createMailTransport(timeoutMs),
}));

const { nextpressMail } = await import("NextPress/mail/nextpressMail");
const { getMailTemplate, purgeMailTemplates } = await import("NextPress/mail/mailCache");

const NAME = "test:hello";

beforeEach(() => {
  nextpressRegistries.mail.register(testAddon("test", { mailTemplates: [
    {
      name: NAME,
      label: "Hello",
      description: "Says hello",
      mailFields: ["name"],
      defaultSubject: "Hi {{name}}",
      defaultContent: { html: "<p>{{name}}</p>", text: "Hi {{name}}" },
    },
  ] }, { dir: "." }));
  findMailTemplate.mockResolvedValue(undefined);
  getSiteOption.mockResolvedValue("Site <no-reply@site.test>");
  createMailTransport.mockImplementation(() =>
    nodemailer.createTransport({ jsonTransport: true })
  );
});

afterEach(() => {
  nextpressRegistries.mail.unregisterAddon("plugin:test");
  purgeMailTemplates([NAME, "gone:mail"]);
  vi.clearAllMocks();
  vi.useRealTimers();
});

// jsonTransport builds the message and sends nothing.
function sent(info: SentMessageInfo) {
  return JSON.parse(String(info.message));
}

test("sends the rendered mail to every address with the sender option", async () => {
  const info = await nextpressMail({
    mailName: NAME,
    to: "a@x.test",
    cc: ["b@x.test"],
    bcc: "c@x.test",
    params: { name: "Ann" },
    attachments: [{ filename: "note.txt", content: "hello" }],
  });

  const message = sent(info);
  expect(message.from).toEqual({ address: "no-reply@site.test", name: "Site" });
  expect(message.to).toEqual([{ address: "a@x.test", name: "" }]);
  expect(message.cc).toEqual([{ address: "b@x.test", name: "" }]);
  expect(message.bcc).toEqual([{ address: "c@x.test", name: "" }]);
  expect(message.subject).toBe("Hi Ann");
  expect(message.html).toBe("<p>Ann</p>");
  expect(message.text).toBe("Hi Ann");
  expect(message.attachments).toHaveLength(1);
});

test("replyTo reaches the message as the Reply-To header", async () => {
  const message = sent(
    await nextpressMail({
      mailName: NAME,
      to: "a@x.test",
      replyTo: "visitor@x.test",
      params: { name: "Ann" },
    })
  );

  expect(message.replyTo).toEqual([{ address: "visitor@x.test", name: "" }]);
});

test("a mail without replyTo has no Reply-To header", async () => {
  const message = sent(
    await nextpressMail({ mailName: NAME, to: "a@x.test", params: { name: "Ann" } })
  );

  expect(message.replyTo).toBeFalsy();
});

test("the edited copy is sent in place of the defaults", async () => {
  findMailTemplate.mockResolvedValue({
    name: NAME,
    label: "Hello",
    description: "",
    subject: "Edited {{name}}",
    htmlContent: "<h1>{{name}}</h1>",
    textContent: "",
  });

  const message = sent(
    await nextpressMail({ mailName: NAME, to: "a@x.test", params: { name: "Ann" } })
  );

  expect(message.subject).toBe("Edited Ann");
  expect(message.html).toBe("<h1>Ann</h1>");
  // Empty text content: html part only.
  expect(message.text).toBeUndefined();
});

test("an unknown mail throws", async () => {
  await expect(nextpressMail({ mailName: "nope:mail", to: "a@x.test" })).rejects.toThrow(
    'Unknown mail "nope:mail"'
  );
});

test("an empty sender option throws and sends nothing", async () => {
  getSiteOption.mockResolvedValue("");

  await expect(
    nextpressMail({ mailName: NAME, to: "a@x.test", params: { name: "Ann" } })
  ).rejects.toThrow("Mail sender is not set");
  expect(createMailTransport).not.toHaveBeenCalled();
});

test("a send slower than the timeout throws and closes the transporter", async () => {
  vi.useFakeTimers();
  const close = vi.fn();
  createMailTransport.mockImplementation(() => ({
    sendMail: () => new Promise(() => {}),
    close,
  }));

  const sending = nextpressMail(
    { mailName: NAME, to: "a@x.test", params: { name: "Ann" } },
    5_000
  );
  const outcome = expect(sending).rejects.toThrow("Mail send timed out after 5s");
  await vi.advanceTimersByTimeAsync(5_000);

  await outcome;
  expect(close).toHaveBeenCalled();
  expect(createMailTransport).toHaveBeenCalledWith(5_000);
});

test("the timeout defaults to 30s", async () => {
  await nextpressMail({ mailName: NAME, to: "a@x.test", params: { name: "Ann" } });

  expect(createMailTransport).toHaveBeenCalledWith(30_000);
});

test("a stored copy for a name nothing registers is not served", async () => {
  findMailTemplate.mockResolvedValue({
    name: "gone:mail",
    label: "Gone",
    description: "",
    subject: "s",
    htmlContent: "h",
    textContent: "",
  });

  expect(await getMailTemplate("gone:mail")).toBeUndefined();
  expect(findMailTemplate).not.toHaveBeenCalled();
});
