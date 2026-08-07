import { expect, test } from "vitest";
import {
  canPublishPage,
  INVALID_SLUG,
  PUBLISH_NEEDS_TITLE,
} from "NextPress/guards/pageTypeGuards";
import { SLUG_INPUT_MAX_LENGTH } from "NextPress/db/schema/slugLimits";

// Pure: the storage layer throws whatever reason this returns, so the reason
// itself is the contract.

test("a valid draft may be written", () => {
  expect(canPublishPage({ slug: "about", title: "", status: "draft" })).toBeUndefined();
});

test.each(["a/b", "", "x".repeat(SLUG_INPUT_MAX_LENGTH + 1)])(
  "the slug %j is refused -- a URL segment is a flat name",
  (slug) => {
    expect(canPublishPage({ slug, title: "About", status: "draft" })).toBe(INVALID_SLUG);
  }
);

test("a slug as long as the input allows may be written", () => {
  const slug = "x".repeat(SLUG_INPUT_MAX_LENGTH);

  expect(canPublishPage({ slug, title: "About", status: "draft" })).toBeUndefined();
});

test("an absent slug is not checked -- an update that leaves it alone keeps the stored one", () => {
  expect(canPublishPage({ title: "About", status: "draft" })).toBeUndefined();
});

test.each(["", undefined])(
  "publishing with the title %j is refused",
  (title) => {
    expect(canPublishPage({ slug: "about", title, status: "published" })).toBe(
      PUBLISH_NEEDS_TITLE
    );
  }
);

test("an untitled draft is fine -- the title is only required to publish", () => {
  expect(canPublishPage({ slug: "about", title: " ", status: "draft" })).toBeUndefined();
});

test("a bad slug is reported before a missing title", () => {
  expect(canPublishPage({ slug: "a/b", title: "", status: "published" })).toBe(INVALID_SLUG);
});
