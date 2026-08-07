import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, testDb, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("NextPress/guards/sectionGuards", () => ({ canCurrentUserManageForms: async () => true }));
// The outbox records events only when more than one instance runs.
vi.mock("NextPress/config/runtime", () => ({ isMultiInstance: () => true }));

const { saveFormAction, deleteFormAction } = await import("../../app/cpanel/(panel)/forms/actions");
const { loadForm, purgeAllForms } = await import("NextPress/forms/server/formCache");
const { DEFAULT_FORM_OPTIONS } = await import("NextPress/forms/shared/formOptions");
const { applyFormInvalidationPayload, FORM_INVALIDATE_CHANNEL } = await import("NextPress/forms/server/formChanges");

beforeEach(async () => {
  await truncateAll();
  purgeAllForms();
});

afterAll(closeTestDb);

// The name and options a builder save sends.
const SAVED = { name: "contact", options: { ...DEFAULT_FORM_OPTIONS, sendTo: "office@example.com" } };

const FORM = { title: "Contact", submitLabel: "Send", fields: [], ...SAVED };

async function savedId(): Promise<number> {
  const result = await saveFormAction(FORM);
  if (!result.ok) throw new Error(result.error);
  return result.form.id;
}

async function formEvents(): Promise<unknown[]> {
  const rows = await rawTestSql`select payload from outbox_events where channel = ${FORM_INVALIDATE_CHANNEL} order by id`;
  return rows.map((row) => row.payload);
}

test("an insert, a replace and a delete each record the form id", async () => {
  const id = await savedId();
  await saveFormAction({ ...FORM, id, title: "Support" });
  await deleteFormAction(id);

  expect(await formEvents()).toEqual([[id], [id], [id]]);
});

test("a rejected save and a replace of a missing form record nothing", async () => {
  await saveFormAction({ ...FORM, title: "" });
  await saveFormAction({ ...FORM, id: 999 });

  expect(await formEvents()).toEqual([]);
});

test("a save shows at once on this instance", async () => {
  const id = await savedId();
  await loadForm(id);

  await saveFormAction({ ...FORM, id, title: "Support" });

  expect((await loadForm(id))?.title).toBe("Support");
});

test("a delete shows at once on this instance", async () => {
  const id = await savedId();
  await loadForm(id);

  await deleteFormAction(id);

  expect(await loadForm(id)).toBeUndefined();
});

test("the event from another instance purges the given forms", async () => {
  const id = await savedId();
  await loadForm(id);
  await rawTestSql`update forms set title = 'Changed elsewhere' where id = ${id}`;

  await applyFormInvalidationPayload([id]);

  expect((await loadForm(id))?.title).toBe("Changed elsewhere");
});

test("the event still purges the forms when the mail sync cannot read the DB", async () => {
  const id = await savedId();
  await loadForm(id);
  await rawTestSql`update forms set title = 'Changed elsewhere' where id = ${id}`;

  const select = vi.spyOn(testDb, "select").mockImplementation(() => {
    throw new Error("db down");
  });
  await expect(applyFormInvalidationPayload([id])).rejects.toThrow("db down");
  select.mockRestore();

  expect((await loadForm(id))?.title).toBe("Changed elsewhere");
});
