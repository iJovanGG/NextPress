import { expect, test, vi } from "vitest";
import { cachedPageContent, purgePageContent } from "NextPress/page-content/pageContentCache";

test("a second read of the same key is served without loading again", async () => {
  const load = vi.fn(async () => ({ title: "Home" }));

  const first = await cachedPageContent("page:1", load);
  const second = await cachedPageContent("page:1", load);

  expect(second).toBe(first);
  expect(load).toHaveBeenCalledTimes(1);
});

test("a missing page is cached too", async () => {
  const load = vi.fn(async () => undefined);

  await cachedPageContent("page:2", load);
  expect(await cachedPageContent("page:2", load)).toBeUndefined();

  expect(load).toHaveBeenCalledTimes(1);
});

test("a purge makes the next read load again", async () => {
  const load = vi.fn(async () => "content");
  await cachedPageContent("page:3", load);

  purgePageContent();
  await cachedPageContent("page:3", load);

  expect(load).toHaveBeenCalledTimes(2);
});

test("a read that a purge overtakes returns what it read, and stores nothing", async () => {
  let finish: (value: string) => void = () => {};
  const slow = cachedPageContent("page:4", () => new Promise<string>((resolve) => (finish = resolve)));

  purgePageContent();
  finish("before the write");

  expect(await slow).toBe("before the write");
  expect(await cachedPageContent("page:4", async () => "after the write")).toBe("after the write");
});
