import { describe, expect, test, vi, beforeEach } from "vitest";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Only the session is stood in for. Both registries are real, so the
// capability name a guard builds from a stem and the type's capabilityType is
// the name a role must actually hold -- a mismatch is a failure here rather
// than a 404 in production, which Set-literal tests could not see.
const currentUserMock = vi.fn();

vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: () => currentUserMock(),
}));

const guards = await import("NextPress/guards/pageGuards");

// Namespaced under owner "test": both registries are pinned on globalThis and
// carry between vitest files. Unregistered first because roles.register unions
// into an existing role, so a second call in one test would otherwise keep the
// capabilities of the first.
function holding(...caps: string[]) {
  nextpressRegistries.roles.unregisterAddon("plugin:test");
  nextpressRegistries.roles.register(testAddon("test", { roles: [
    { name: "test:contrib", label: "Contrib", capabilities: caps },
  ] }));
  currentUserMock.mockResolvedValue({ userId: "me", userRole: "test:contrib" });
}

const mine = { pageType: "blogPost", authorId: "me", status: "draft" } as const;
const theirs = { pageType: "blogPost", authorId: "them", status: "draft" } as const;
const minePub = { pageType: "blogPost", authorId: "me", status: "published" } as const;

beforeEach(() => {
  for (const pageType of nextpressRegistries.pageTypes.declared()) nextpressRegistries.pageTypes.unregisterAddon(pageType.owner);
  nextpressRegistries.roles.unregisterAddon("plugin:test");
  currentUserMock.mockReset();

  nextpressRegistries.pageTypes.register(testAddon("blog", {
    pageTypes: [
      { name: "blogPost", capabilityType: "blog:blogposts" },
    ],
    pageOptionGroups: [],
    pageOptions: [],
  }));
});

describe("contributor holding only edit + delete", () => {
  beforeEach(() => holding("edit_blog:blogposts", "delete_blog:blogposts"));

  test("edits own draft", async () =>
    expect(await guards.canCurrentUserEditPage(mine)).toBeDefined());

  test("cannot edit others", async () =>
    expect(await guards.canCurrentUserEditPage(theirs)).toBeUndefined());

  test("cannot edit own published", async () =>
    expect(await guards.canCurrentUserEditPage(minePub)).toBeUndefined());

  test("deletes own draft", async () =>
    expect(await guards.canCurrentUserDeletePage(mine)).toBe(true));

  test("cannot delete others", async () =>
    expect(await guards.canCurrentUserDeletePage(theirs)).toBeUndefined());

  test("cannot delete own published", async () =>
    expect(await guards.canCurrentUserDeletePage(minePub)).toBeUndefined());

  test("purge ignores published, checks ownership", async () => {
    expect(await guards.canCurrentUserPurgePage(minePub)).toBe(true);
    expect(await guards.canCurrentUserPurgePage(theirs)).toBeUndefined();
  });

  test("visibility scopes to own", async () => {
    expect(
      (await guards.canCurrentUserListPageType("blogPost"))?.visibility
    ).toEqual({ authorId: "me" });
  });

  // Editing does not entitle you to put a page on the public site.
  test("edit access reports no publishing", async () => {
    expect((await guards.canCurrentUserEditPage(mine))?.canPublish).toBe(false);
  });

  test("publish_* turns it on without widening anything else", async () => {
    holding("edit_blog:blogposts", "publish_blog:blogposts");
    expect((await guards.canCurrentUserEditPage(mine))?.canPublish).toBe(true);
    expect(await guards.canCurrentUserEditPage(theirs)).toBeUndefined();
  });
});

describe("visibility", () => {
  test("edit_others lists everyone's pages", async () => {
    holding("edit_blog:blogposts", "edit_others_blog:blogposts");
    expect(
      (await guards.canCurrentUserListPageType("blogPost"))?.visibility
    ).toEqual({ authorId: undefined });
  });

  test("the list itself needs edit", async () => {
    holding("edit_others_blog:blogposts");
    expect(await guards.canCurrentUserListPageType("blogPost")).toBeUndefined();
  });
});

describe("unknown type falls back to core pages", () => {
  const orphan = { pageType: "nope", authorId: "me", status: "draft" } as const;

  test("uses edit_pages", async () => {
    holding("edit_pages");
    expect(await guards.canCurrentUserEditPage(orphan)).toBeDefined();

    holding("edit_blog:blogposts");
    expect(await guards.canCurrentUserEditPage(orphan)).toBeUndefined();
  });
});

describe("creating", () => {
  test("needs edit on the type, and reports publishing separately", async () => {
    holding("edit_blog:blogposts");
    const create = await guards.canCurrentUserCreatePageOfType("blogPost");
    expect(create).toEqual({ canPublish: false, authorId: "me" });

    holding("edit_blog:blogposts", "publish_blog:blogposts");
    expect(
      (await guards.canCurrentUserCreatePageOfType("blogPost"))?.canPublish
    ).toBe(true);
  });

  test("refuses a type you cannot edit", async () => {
    holding("edit_pages");
    expect(
      await guards.canCurrentUserCreatePageOfType("blogPost")
    ).toBeUndefined();
  });
});

// The builder gate: none of this was tested before, and every guard's
// signed-out path shipped without a test.
describe("canCurrentUserUseBuilder", () => {
  test("true when any one declared type is editable", async () => {
    nextpressRegistries.pageTypes.register(testAddon("shop", {
      pageTypes: [
        { name: "product", capabilityType: "shop:products" },
      ],
      pageOptionGroups: [],
      pageOptions: [],
    }));

    holding("edit_shop:products");
    expect(await guards.canCurrentUserUseBuilder()).toBe(true);
  });

  test("false when no declared type is editable", async () => {
    holding("manage_media");
    expect(await guards.canCurrentUserUseBuilder()).toBe(false);
  });
});

describe("signed out", () => {
  beforeEach(() => currentUserMock.mockResolvedValue(undefined));

  test("every guard refuses", async () => {
    expect(await guards.canCurrentUserEditPage(mine)).toBeUndefined();
    expect(await guards.canCurrentUserDeletePage(mine)).toBeUndefined();
    expect(await guards.canCurrentUserPurgePage(mine)).toBeUndefined();
    expect(await guards.canCurrentUserListPageType("blogPost")).toBeUndefined();
    expect(
      await guards.canCurrentUserCreatePageOfType("blogPost")
    ).toBeUndefined();
    expect(await guards.canCurrentUserUseBuilder()).toBe(false);
  });
});

describe("a missing subject", () => {
  beforeEach(() => holding("edit_blog:blogposts", "delete_blog:blogposts"));

  test("is refused like a missing capability", async () => {
    expect(await guards.canCurrentUserEditPage(undefined)).toBeUndefined();
    expect(await guards.canCurrentUserDeletePage(undefined)).toBeUndefined();
    expect(await guards.canCurrentUserPurgePage(undefined)).toBeUndefined();
  });
});
