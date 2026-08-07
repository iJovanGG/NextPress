import { beforeEach, expect, test, vi } from "vitest";
import type { TaxonomyRequestContext } from "NextPress/request-store/requestStore";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

const currentUserCanMock = vi.fn();

vi.mock("NextPress/authorization/capabilities", () => ({
  currentUserCan: (capability: string) => currentUserCanMock(capability),
}));

// The page guard reads the session and the database, and this item does not use it.
vi.mock("NextPress/guards/pageGuards", () => ({ canCurrentUserEditPage: vi.fn() }));

const { CORE_TOPBAR_ITEMS } = await import("NextPress/cpanel-bar/coreTopbarItems");

const declared = CORE_TOPBAR_ITEMS.find((entry) => entry.name === "edit-term");
const process = declared?.process;
if (typeof process !== "function") throw new Error("edit-term must be a function");

const term: TaxonomyRequestContext = {
  requestId: "r1",
  data: {},
  taxonomyName: "category",
  taxonomySlug: "category",
  taxonomyRoot: false,
  taxonomyOptions: {},
  termId: 12,
  termSlug: "finance",
  termTitle: "Finance",
  termOptions: {},
  parents: [],
};

beforeEach(() => {
  currentUserCanMock.mockReset();
  vi.spyOn(nextpressRegistries.taxonomies, "get").mockReturnValue({
    name: "category",
    capabilities: { edit: "edit_categories" },
  } as ReturnType<typeof nextpressRegistries.taxonomies.get>);
});

test("a user that may edit the taxonomy gets a link to the term form", async () => {
  currentUserCanMock.mockResolvedValue(true);

  expect(await process(term)).toEqual({ label: "Edit term", href: "/cpanel/taxonomies/category/12" });
  expect(currentUserCanMock).toHaveBeenCalledWith("edit_categories");
});

test("a user that may not edit the taxonomy gets no link", async () => {
  currentUserCanMock.mockResolvedValue(false);

  expect(await process(term)).toBeUndefined();
});

test("the taxonomy root has no term to edit", async () => {
  currentUserCanMock.mockResolvedValue(true);
  const root: TaxonomyRequestContext = { requestId: "r1", data: {}, taxonomyName: "category", taxonomySlug: "category", taxonomyRoot: true, taxonomyOptions: {} };

  expect(await process(root)).toBeUndefined();
});
