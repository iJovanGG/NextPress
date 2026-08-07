import { beforeEach, describe, expect, test } from "vitest";
import type { PageWithAuthor } from "NextPress/db/queries/pages";
import { toPageTableRows } from "../../app/cpanel/(panel)/pages/pageList";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// The registry lives on globalThis, so it survives between test files in one
// process. Cleared per test rather than per file.
function reset() {
  for (const pageType of nextpressRegistries.pageTypes.declared()) nextpressRegistries.pageTypes.unregisterAddon(pageType.owner);
}

beforeEach(() => {
  reset();
  nextpressRegistries.pageTypes.register(testAddon("core", {
    pageTypes: [{ name: "page" }],
    pageOptionGroups: [],
    pageOptions: [],
  }));
});

// Only the columns the projection reads are meaningful; the rest of the entry is
// filled to satisfy the type.
const pageEntry = (overrides: Partial<PageWithAuthor> = {}): PageWithAuthor => ({
  id: 1,
  slug: "about",
  title: "About",
  status: "draft",
  pageType: "page",
  authorName: "Ada",
  authorEmail: "ada@example.test",
  updatedAt: new Date("2026-01-02T03:04:05Z"),
  urlPath: null,
  ...overrides,
});

describe("author", () => {
  test("carries the joined name and email through", () => {
    const [mapped] = toPageTableRows([pageEntry()]);

    expect(mapped.authorName).toBe("Ada");
    expect(mapped.authorEmail).toBe("ada@example.test");
  });

  // The column is notNull, but the query reaches it through a leftJoin, so the
  // projection must survive an entry the join did not match.
  test("passes a missing author through as null", () => {
    const [mapped] = toPageTableRows([
      pageEntry({ authorName: null, authorEmail: null }),
    ]);

    expect(mapped.authorName).toBeNull();
    expect(mapped.authorEmail).toBeNull();
  });

  test("does not expose the author id to the client", () => {
    const [mapped] = toPageTableRows([pageEntry()]);

    expect(mapped).not.toHaveProperty("authorId");
  });
});

test("serialises updatedAt rather than crossing as a Date", () => {
  const [mapped] = toPageTableRows([pageEntry()]);

  expect(mapped.updatedAt).toBe("2026-01-02T03:04:05.000Z");
});

describe("path", () => {
  test("is the url of the page's route", () => {
    expect(toPageTableRows([pageEntry({ urlPath: "category/news/about" })])[0].path).toBe("category/news/about");
  });

  test("is the root for a route with an empty url", () => {
    expect(toPageTableRows([pageEntry({ urlPath: "" })])[0].path).toBe("");
  });

  test("is the type's prefix and the slug for a page without a route", () => {
    expect(toPageTableRows([pageEntry({ urlPath: null })])[0].path).toBe("about");
  });
});
