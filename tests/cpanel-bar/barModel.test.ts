import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CORE_KEY } from "NextPress/addons/types";
import { CORE_TOPBAR_ITEMS } from "NextPress/cpanel-bar/coreTopbarItems";
import type { TopbarItemDeclaration } from "NextPress/cpanel-bar/topbarItemRegistry";
import type { PageRequestContext, RequestUser } from "NextPress/request-store/requestStore";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { registerCorePageTypes, testAddon } from "../helpers/testAddon";

// The session and the one database read are stood in for. Every registry is
// real, so the capability a guard asks for is the one a role must hold.
const findUserContactByIdMock = vi.fn();
const currentUserMock = vi.fn();

vi.mock("NextPress/db/queries/users", () => ({
  findUserContactById: (id: string) => findUserContactByIdMock(id),
}));

vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: () => currentUserMock(),
}));

const { cpanelBarFor } = await import("NextPress/cpanel-bar/barModel");

const userHolding = (...caps: string[]): RequestUser => ({
  userId: "me",
  role: "test:staff",
  caps: new Set(caps),
});

const contextFor = (
  user?: RequestUser,
  page: Partial<PageRequestContext["page"]> = {}
): PageRequestContext => ({
  requestId: "r1",
  user,
  data: {},
  page: {
    id: 7,
    title: "Home",
    slug: "home",
    authorId: "me",
    pageType: "page",
    status: "published",
    createdAt: new Date(0),
    options: {},
    ...page,
  },
});

const labelsOf = async (context: PageRequestContext) =>
  (await cpanelBarFor(context))?.items.map((item) => item.label);

// The role the guards read: they ask the session for it, not the context.
function signedInHolding(...caps: string[]) {
  nextpressRegistries.roles.unregisterAddon("plugin:test");
  nextpressRegistries.roles.register(
    testAddon("test", { roles: [{ name: "test:staff", label: "Staff", capabilities: caps }] })
  );
  currentUserMock.mockResolvedValue({ userId: "me", userRole: "test:staff" });
}

const withItems = (name: string, topbarItems: TopbarItemDeclaration[]) => {
  nextpressRegistries.topbarItems.register(testAddon(name, { topbarItems }));
};

const item = (name: string, process: TopbarItemDeclaration["process"], targetType: TopbarItemDeclaration["targetType"] = "*") => ({
  name,
  targetType,
  process,
});

const shows = (label: string, href = "/somewhere") => () => ({ label, href });

beforeEach(() => {
  findUserContactByIdMock.mockReset();
  findUserContactByIdMock.mockResolvedValue({ id: "me", name: "Ada", email: "ada@example.com" });
  currentUserMock.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  nextpressRegistries.topbarItems.unregisterAddon("plugin:a");
  nextpressRegistries.topbarItems.unregisterAddon("plugin:b");
  nextpressRegistries.topbarItems.unregisterAddon(CORE_KEY);
  nextpressRegistries.roles.unregisterAddon("plugin:test");
  vi.restoreAllMocks();
});

describe("cpanelBarFor access", () => {
  test("a signed-out visitor gets no bar", async () => {
    expect(await cpanelBarFor(contextFor(undefined))).toBeUndefined();
  });

  test("a signed-in user without cpanelAccess gets no bar", async () => {
    expect(await cpanelBarFor(contextFor(userHolding("manage_media")))).toBeUndefined();
  });

  test("a user with cpanelAccess gets the bar with their name and email", async () => {
    const bar = await cpanelBarFor(contextFor(userHolding("cpanelAccess")));

    expect(bar?.user).toEqual({ id: "me", name: "Ada", email: "ada@example.com" });
  });

  test("a user that is gone leaves the name and email empty", async () => {
    findUserContactByIdMock.mockResolvedValue(undefined);

    const bar = await cpanelBarFor(contextFor(userHolding("cpanelAccess")));

    expect(bar?.user).toEqual({ id: "me", name: "", email: "" });
  });

  test("a hidden bar runs no item", async () => {
    const run = vi.fn(shows("Never"));
    withItems("a", [item("spy", run)]);

    await cpanelBarFor(contextFor(userHolding()));

    expect(run).not.toHaveBeenCalled();
  });
});

describe("cpanelBarFor items", () => {
  const staff = userHolding("cpanelAccess");

  test("an item shows on the page types it names and on no other", async () => {
    withItems("a", [item("orders", shows("Orders"), ["pageType:product"])]);

    expect(await labelsOf(contextFor(staff, { pageType: "product" }))).toEqual(["Orders"]);
    expect(await labelsOf(contextFor(staff, { pageType: "post" }))).toEqual([]);
  });

  test('"*" shows an item on every page type', async () => {
    withItems("a", [item("everywhere", shows("Hi"), "*")]);

    expect(await labelsOf(contextFor(staff, { pageType: "post" }))).toEqual(["Hi"]);
    expect(await labelsOf(contextFor(staff, { pageType: "product" }))).toEqual(["Hi"]);
  });

  test("a context without a page matches only the items for every page type", async () => {
    withItems("a", [
      item("everywhere", shows("Everywhere"), "*"),
      item("orders", shows("Orders"), ["pageType:product"]),
    ]);
    const noPage = { ...contextFor(staff), page: undefined } as unknown as PageRequestContext;

    expect(await labelsOf(noPage)).toEqual(["Everywhere"]);
  });

  test("the process receives the page context", async () => {
    const run = vi.fn(shows("Seen"));
    withItems("a", [item("spy", run)]);
    const context = contextFor(staff, { slug: "about" });

    await cpanelBarFor(context);

    expect(run).toHaveBeenCalledWith(context);
  });

  test("an async process is awaited", async () => {
    withItems("a", [item("slow", async () => ({ label: "Later", href: "/later" }))]);

    expect(await labelsOf(contextFor(staff))).toEqual(["Later"]);
  });

  test("the href is kept as the process returned it", async () => {
    withItems("a", [item("away", shows("Docs", "https://example.com/docs"))]);

    expect((await cpanelBarFor(contextFor(staff)))?.items).toEqual([
      { label: "Docs", href: "https://example.com/docs" },
    ]);
  });

  test("addons come in registration order, and each addon's items in declaration order", async () => {
    withItems("a", [item("a1", shows("A1")), item("a2", shows("A2"))]);
    withItems("b", [item("b1", shows("B1"))]);

    expect(await labelsOf(contextFor(staff))).toEqual(["A1", "A2", "B1"]);
  });

  test("a process that returns undefined hides only its own item", async () => {
    withItems("a", [item("hidden", () => undefined), item("shown", shows("Shown"))]);

    expect(await labelsOf(contextFor(staff))).toEqual(["Shown"]);
  });

  test.each([
    ["a missing label", () => ({ href: "/x" })],
    ["an empty label", () => ({ label: "  ", href: "/x" })],
    ["a label that is not a string", () => ({ label: 3, href: "/x" })],
    ["a javascript: href", () => ({ label: "Bad", href: "javascript:alert(1)" })],
    ["a protocol-relative href", () => ({ label: "Bad", href: "//evil.example" })],
    ["a backslash href", () => ({ label: "Bad", href: "/\\evil.example" })],
    ["a tab href", () => ({ label: "Bad", href: "/\t/evil.example" })],
    ["a newline href", () => ({ label: "Bad", href: "/\n/evil.example" })],
    ["a bare word href", () => ({ label: "Bad", href: "orders" })],
    ["no href", () => ({ label: "Bad" })],
    ["a string", () => "Bad"],
    ["null", () => null],
  ])("%s drops only its own item", async (_name, process) => {
    withItems("a", [item("bad", process), item("good", shows("Good"))]);

    expect(await labelsOf(contextFor(staff))).toEqual(["Good"]);
  });

  test("a process that throws drops only its own item and is logged", async () => {
    withItems("a", [
      item("boom", () => {
        throw new Error("boom");
      }),
      item("good", shows("Good")),
    ]);

    expect(await labelsOf(contextFor(staff))).toEqual(["Good"]);
    expect(console.error).toHaveBeenCalled();
  });

  test("a process that rejects drops only its own item", async () => {
    withItems("a", [item("boom", async () => Promise.reject(new Error("no"))), item("good", shows("Good"))]);

    expect(await labelsOf(contextFor(staff))).toEqual(["Good"]);
  });
});

describe("core Edit item", () => {
  const staff = userHolding("cpanelAccess");

  beforeEach(() => {
    for (const pageType of nextpressRegistries.pageTypes.declared()) {
      nextpressRegistries.pageTypes.unregisterAddon(pageType.owner);
    }
    registerCorePageTypes();
    nextpressRegistries.pageTypes.register(
      testAddon("blog", {
        pageTypes: [{ name: "product", label: "Product", slug: "product", capabilityType: "shop:products" }],
      })
    );
    nextpressRegistries.topbarItems.register({
      key: CORE_KEY,
      name: CORE_KEY,
      type: "core",
      dir: process.cwd(),
      manifest: { name: CORE_KEY, topbarItems: CORE_TOPBAR_ITEMS },
    });
  });

  afterEach(() => {
    for (const pageType of nextpressRegistries.pageTypes.declared()) {
      nextpressRegistries.pageTypes.unregisterAddon(pageType.owner);
    }
  });

  test("the author of a published page sees Edit with the page type label, linked to the builder", async () => {
    signedInHolding("edit_pages", "edit_published_pages");

    expect((await cpanelBarFor(contextFor(staff, { id: 7 })))?.items).toEqual([
      { label: "Edit Page", href: "/cpanel/page/builder?page=7" },
    ]);
  });

  test("a custom page type names itself in the label", async () => {
    signedInHolding("edit_shop:products", "edit_published_shop:products");

    expect(await labelsOf(contextFor(staff, { pageType: "product" }))).toEqual(["Edit Product"]);
  });

  test("another author's page needs edit_others", async () => {
    signedInHolding("edit_pages", "edit_published_pages");
    const theirs = contextFor(staff, { authorId: "them" });

    expect(await labelsOf(theirs)).toEqual([]);

    signedInHolding("edit_pages", "edit_published_pages", "edit_others_pages");
    expect(await labelsOf(theirs)).toEqual(["Edit Page"]);
  });

  test("a published page needs edit_published", async () => {
    signedInHolding("edit_pages");

    expect(await labelsOf(contextFor(staff))).toEqual([]);
  });

  test("a user who cannot edit the type sees no Edit", async () => {
    signedInHolding("edit_pages", "edit_published_pages");

    expect(await labelsOf(contextFor(staff, { pageType: "product" }))).toEqual([]);
  });

  test("a context without a page has nothing to edit", async () => {
    signedInHolding("edit_pages", "edit_published_pages");
    const noPage = { ...contextFor(staff), page: undefined } as unknown as PageRequestContext;

    expect(await labelsOf(noPage)).toEqual([]);
  });

  test("a page without an id has nothing to edit", async () => {
    signedInHolding("edit_pages", "edit_published_pages");

    expect(await labelsOf(contextFor(staff, { id: undefined }))).toEqual([]);
  });

  test("core's item comes before an addon's", async () => {
    signedInHolding("edit_pages", "edit_published_pages");
    withItems("a", [item("orders", shows("Orders"))]);

    expect(await labelsOf(contextFor(staff))).toEqual(["Edit Page", "Orders"]);
  });
});
