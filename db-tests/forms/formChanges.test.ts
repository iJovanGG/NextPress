import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("NextPress/guards/sectionGuards", () => ({ canCurrentUserManageForms: async () => true }));

const syncFormMailsOf = vi.fn<(ids: number[]) => Promise<void>>();
vi.mock("NextPress/forms/server/formMailTemplates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("NextPress/forms/server/formMailTemplates")>()),
  syncFormMailsOf: (ids: number[]) => syncFormMailsOf(ids),
}));

const { saveFormAction, createFormAction, deleteFormAction } = await import("../../app/cpanel/(panel)/forms/actions");
const { loadForm, purgeAllForms } = await import("NextPress/forms/server/formCache");
const { DEFAULT_FORM_OPTIONS } = await import("NextPress/forms/shared/formOptions");

beforeEach(async () => {
  await truncateAll();
  purgeAllForms();
  syncFormMailsOf.mockReset();
  syncFormMailsOf.mockResolvedValue(undefined);
});

afterAll(closeTestDb);

const FORM = { title: "Contact", name: "contact", submitLabel: "Send", fields: [], options: DEFAULT_FORM_OPTIONS };

test("each write syncs the mails of the form it changed", async () => {
  const created = await createFormAction("First");
  if (!created.ok) throw new Error(created.error);
  const saved = await saveFormAction({ ...FORM, id: created.form.id });
  await deleteFormAction(created.form.id);

  expect(syncFormMailsOf.mock.calls).toEqual([[[created.form.id]], [[created.form.id]], [[created.form.id]]]);
  expect(saved.ok).toBe(true);
});

test("a save succeeds and the form is fresh when the mail sync fails", async () => {
  const created = await saveFormAction(FORM);
  if (!created.ok) throw new Error(created.error);
  const { id } = created.form;
  await loadForm(id);
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  syncFormMailsOf.mockRejectedValue(new Error("db down"));

  const result = await saveFormAction({ ...FORM, id, title: "Support" });

  expect(result.ok).toBe(true);
  expect(error).toHaveBeenCalledTimes(1);
  expect((await loadForm(id))?.title).toBe("Support");
  error.mockRestore();
});
