import { beforeEach, expect, test, vi } from "vitest";
import type { StoredForm } from "NextPress/db/queries/forms";
import { DEFAULT_FORM_OPTIONS } from "NextPress/forms/shared/formOptions";

const findForm = vi.fn<(id: number) => Promise<StoredForm | undefined>>();
vi.mock("NextPress/db/queries/forms", () => ({ findForm }));

const { loadForm, purgeForms } = await import("NextPress/forms/server/formCache");

function form(title: string): StoredForm {
  return { id: 2, title, name: "contact", submitLabel: "Send", fields: [], options: DEFAULT_FORM_OPTIONS, updatedAt: new Date(0) };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => (resolve = settle));
  return { promise, resolve };
}

beforeEach(() => {
  purgeForms([2]);
  findForm.mockReset();
});

test("concurrent misses share one load", async () => {
  findForm.mockResolvedValue(form("Contact"));

  const [first, second] = await Promise.all([loadForm(2), loadForm(2)]);

  expect(findForm).toHaveBeenCalledTimes(1);
  expect(first?.title).toBe("Contact");
  expect(second).toBe(first);
});

test("a hit is served without a load", async () => {
  findForm.mockResolvedValue(form("Contact"));
  await loadForm(2);

  expect((await loadForm(2))?.title).toBe("Contact");
  expect(findForm).toHaveBeenCalledTimes(1);
});

test("a missing form is cached too", async () => {
  findForm.mockResolvedValue(undefined);
  await loadForm(2);

  expect(await loadForm(2)).toBeUndefined();
  expect(findForm).toHaveBeenCalledTimes(1);
});

test("a purge makes the next read load again", async () => {
  findForm.mockResolvedValueOnce(form("Old")).mockResolvedValueOnce(form("New"));
  await loadForm(2);
  purgeForms([2]);

  expect((await loadForm(2))?.title).toBe("New");
});

test("a purge during a load keeps that load out of the cache", async () => {
  const slow = deferred<StoredForm | undefined>();
  findForm.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(form("New"));

  const pending = loadForm(2);
  purgeForms([2]);
  slow.resolve(form("Old"));

  expect((await pending)?.title).toBe("Old");
  expect((await loadForm(2))?.title).toBe("New");
});

test("a failed load is not cached", async () => {
  findForm.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce(form("Contact"));

  await expect(loadForm(2)).rejects.toThrow("down");
  expect((await loadForm(2))?.title).toBe("Contact");
});
