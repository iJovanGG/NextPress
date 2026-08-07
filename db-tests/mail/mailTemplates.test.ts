import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, truncateAll } from "../client";
import { testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { deleteMailTemplate, findMailTemplate, findMailTemplates, upsertMailTemplate } =
  await import("NextPress/db/queries/mailTemplates");
const { getMailTemplate, purgeMailTemplates } = await import("NextPress/mail/mailCache");

const NAME = "test:hello";

const ROW = {
  name: NAME,
  label: "Hello",
  description: "Says hello",
  subject: "Hi {{name}}",
  htmlContent: "<p>{{name}}</p>",
  textContent: "Hi {{name}}",
};

beforeEach(async () => {
  await truncateAll();
  nextpressRegistries.mail.register(testAddon("test", { mailTemplates: [
    {
      name: NAME,
      label: "Hello",
      description: "Says hello",
      mailFields: ["name"],
      defaultSubject: "Default {{name}}",
      defaultContent: { html: "<i>{{name}}</i>", text: "" },
    },
  ] }, { dir: "." }));
});

afterEach(() => {
  nextpressRegistries.mail.unregisterAddon("plugin:test");
  purgeMailTemplates([NAME]);
});

afterAll(closeTestDb);

test("an upsert of an existing name replaces the content, not the row", async () => {
  await upsertMailTemplate(ROW);
  const second = await upsertMailTemplate({ ...ROW, subject: "Changed" });

  expect(second.subject).toBe("Changed");
  expect(await findMailTemplate(NAME)).toMatchObject({ subject: "Changed" });
});

test("delete removes the row", async () => {
  await upsertMailTemplate(ROW);
  await deleteMailTemplate(NAME);

  expect(await findMailTemplate(NAME)).toBeUndefined();
});

test("findMailTemplates returns only the named rows that exist", async () => {
  await upsertMailTemplate(ROW);
  await upsertMailTemplate({ ...ROW, name: "test:other" });

  const rows = await findMailTemplates([NAME, "test:missing"]);

  expect(rows.map((row) => row.name)).toEqual([NAME]);
});

test("findMailTemplates with no names returns nothing", async () => {
  await upsertMailTemplate(ROW);

  expect(await findMailTemplates([])).toEqual([]);
});

test("with no row the cache serves the declared defaults", async () => {
  expect(await getMailTemplate(NAME)).toMatchObject({
    subject: "Default {{name}}",
    content: { html: "<i>{{name}}</i>", text: "" },
    edited: false,
  });
});

test("with a row the cache serves the edited copy", async () => {
  await upsertMailTemplate(ROW);

  expect(await getMailTemplate(NAME)).toMatchObject({
    label: "Hello",
    description: "Says hello",
    subject: "Hi {{name}}",
    content: { html: "<p>{{name}}</p>", text: "Hi {{name}}" },
    edited: true,
  });
});
