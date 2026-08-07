import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { getMailTemplate } from "NextPress/mail/mailCache";
import type { ManifestMailTemplate } from "NextPress/mail/types";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// The registry purges the cache, whose fetch reaches the DB client.
vi.mock("NextPress/db/queries/mailTemplates", () => ({
  findMailTemplate: async () => undefined,
}));

let root: string;
let addonDir: string;

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "nextpress-mail-"));
  addonDir = path.join(root, "addon");
  mkdirSync(path.join(addonDir, "mails"), { recursive: true });
  writeFileSync(path.join(addonDir, "mails", "hello.html"), "<p>{{name}}</p>");
  writeFileSync(path.join(root, "outside.html"), "<p>secret</p>");
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

// The registry lives on globalThis.
afterEach(() => {
  nextpressRegistries.mail.unregisterAddon("plugin:addon");
  nextpressRegistries.mail.unregisterAddon("plugin:other");
  vi.restoreAllMocks();
});

function mail(overrides: Partial<ManifestMailTemplate> = {}): ManifestMailTemplate {
  return {
    name: "addon:hello",
    label: "Hello",
    description: "Says hello",
    mailFields: ["name"],
    defaultSubject: "Hi {{name}}",
    defaultContent: { html: "file:mails/hello.html", text: "Hi {{name}}" },
    ...overrides,
  };
}

test("a file: value is read from the folder, inline text is kept", () => {
  nextpressRegistries.mail.register(testAddon("addon", { mailTemplates: [mail()] }, { dir: addonDir }));

  expect(nextpressRegistries.mail.get("addon:hello")).toEqual({
    name: "addon:hello",
    owner: "plugin:addon",
    label: "Hello",
    description: "Says hello",
    mailFields: ["name"],
    defaultSubject: "Hi {{name}}",
    defaultContent: { html: "<p>{{name}}</p>", text: "Hi {{name}}" },
  });
});

test("a missing file skips only that mail", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  nextpressRegistries.mail.register(testAddon("addon", { mailTemplates: [
    mail({ name: "addon:broken", defaultContent: { html: "file:mails/nope.html", text: "" } }),
    mail(),
  ] }, { dir: addonDir }));

  expect(nextpressRegistries.mail.get("addon:broken")).toBeUndefined();
  expect(nextpressRegistries.mail.get("addon:hello")).toBeDefined();
  expect(warn).toHaveBeenCalledOnce();
});

test("a path out of the folder is refused", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});

  nextpressRegistries.mail.register(testAddon("addon", { mailTemplates: [
    mail({ defaultContent: { html: "file:../outside.html", text: "" } }),
  ] }, { dir: addonDir }));

  expect(nextpressRegistries.mail.get("addon:hello")).toBeUndefined();
});

test("an entry without a description is skipped", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const entry: Partial<ManifestMailTemplate> = mail();
  delete entry.description;

  nextpressRegistries.mail.register(testAddon("addon", { mailTemplates: [entry as ManifestMailTemplate] }, { dir: addonDir }));

  expect(nextpressRegistries.mail.get("addon:hello")).toBeUndefined();
});

test("a default that uses an undeclared field is skipped", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});

  nextpressRegistries.mail.register(testAddon("addon", { mailTemplates: [mail({ defaultSubject: "Hi {{nmae}}" })] }, { dir: addonDir }));

  expect(nextpressRegistries.mail.get("addon:hello")).toBeUndefined();
});

test("a name another owner holds is not taken over", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});

  nextpressRegistries.mail.register(testAddon("addon", { mailTemplates: [mail()] }, { dir: addonDir }));
  nextpressRegistries.mail.register(testAddon("other", { mailTemplates: [mail({ label: "Stolen" })] }, { dir: addonDir }));

  expect(nextpressRegistries.mail.get("addon:hello")?.label).toBe("Hello");
});

test("unregister drops only that owner's mails", () => {
  nextpressRegistries.mail.register(testAddon("addon", { mailTemplates: [mail()] }, { dir: addonDir }));
  nextpressRegistries.mail.register(testAddon("other", { mailTemplates: [mail({ name: "other:hello" })] }, { dir: addonDir }));

  nextpressRegistries.mail.unregisterAddon("plugin:addon");

  expect(nextpressRegistries.mail.get("addon:hello")).toBeUndefined();
  expect(nextpressRegistries.mail.get("other:hello")).toBeDefined();
});

test("register purges a cached not-found, so a new mail is served at once", async () => {
  expect(await getMailTemplate("addon:hello")).toBeUndefined();

  nextpressRegistries.mail.register(testAddon("addon", { mailTemplates: [mail()] }, { dir: addonDir }));

  expect(await getMailTemplate("addon:hello")).toBeDefined();
});

test("unregister purges the cache, so the mail stops being served", async () => {
  nextpressRegistries.mail.register(testAddon("addon", { mailTemplates: [mail()] }, { dir: addonDir }));
  expect(await getMailTemplate("addon:hello")).toBeDefined();

  nextpressRegistries.mail.unregisterAddon("plugin:addon");

  expect(await getMailTemplate("addon:hello")).toBeUndefined();
});
