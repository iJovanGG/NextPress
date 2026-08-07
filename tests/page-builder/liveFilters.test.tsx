import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PageRenderer from "NextPress/page-builder/PageRenderer";
import { registerElement } from "NextPress/addon-runtime/componentRegistry";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import { cloneNode, type CanvasNode } from "NextPress/documents/tree";
import type { NodeFilter } from "NextPress/filters/filterModule";
import { buildFilterContext } from "NextPress/filters/filterContext";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { runWithRequest, type PageRequestContext } from "NextPress/request-store/requestStore";
import { registerCorePageElements, testAddon } from "../helpers/testAddon";

const CLIENT_SRC = "/test/marker.js";

const { loadInitialData } = vi.hoisted(() => ({ loadInitialData: vi.fn(async () => null) }));
vi.mock("NextPress/page-builder/registry/dataLoader", () => ({ loadInitialData }));

const marker = testAddon("test", {
  pageElements: [{ name: "marker", clientRenderFile: CLIENT_SRC, loadData: "file:/loader.mjs;function:load" }],
});

const page = {
  id: 1,
  title: "Home",
  slug: "home",
  authorId: "a1",
  pageType: "page",
  status: "published" as const,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  options: {},
};
const signedIn: PageRequestContext = {
  requestId: "r1",
  data: {},
  page,
  user: { userId: "u1", role: "editor", caps: new Set(["edit_pages"]) },
};
const signedOut: PageRequestContext = { requestId: "r2", data: {}, page };

function marked(name: string, filter?: NodeFilter, children: CanvasNode[] = []): CanvasNode {
  return {
    key: `test:marker-${name}`,
    elementId: "test:marker",
    props: {},
    settings: {},
    children,
    ...(filter && { filter }),
  };
}

async function html(nodes: CanvasNode[], request: PageRequestContext) {
  return runWithRequest(request, async () =>
    renderToStaticMarkup(<>{await new PageRenderer().renderPage(nodes)}</>)
  );
}

beforeAll(registerCorePageElements);

beforeEach(() => {
  loadInitialData.mockClear();
  registerElement(CLIENT_SRC, (props) => <b data-marker={String(props.nodeKey)} />);
  nextpressRegistries.elements.register(marker);
});

afterEach(() => {
  vi.restoreAllMocks();
  nextpressRegistries.elements.unregisterAddon(marker.key);
});

test("include renders the element only when the expression is true", async () => {
  const node = marked("a", { mode: "include", expression: "user?.role === 'editor'" });

  expect(await html([node], signedIn)).toContain("data-marker");
  expect(await html([node], signedOut)).not.toContain("data-marker");
});

test("omit omits the element only when the expression is true", async () => {
  const node = marked("a", { mode: "omit", expression: "!user" });

  expect(await html([node], signedIn)).toContain("data-marker");
  expect(await html([node], signedOut)).not.toContain("data-marker");
});

test("with no request, or one without a page, every filtered element is omitted", async () => {
  const included = marked("a", { mode: "include", expression: "true" });
  const omitted = marked("b", { mode: "omit", expression: "false" });
  const unfiltered = marked("c");
  const render = async (nodes: CanvasNode[]) =>
    renderToStaticMarkup(<>{await new PageRenderer().renderPage(nodes)}</>);
  const withoutPage: PageRequestContext = { requestId: "r3", data: {}, page: undefined as never };

  expect(await render([included])).not.toContain("data-marker");
  expect(await render([omitted])).not.toContain("data-marker");
  expect(await render([unfiltered])).toContain("data-marker");
  expect(await runWithRequest(withoutPage, () => render([included]))).not.toContain("data-marker");
  expect(await runWithRequest(withoutPage, () => render([omitted]))).not.toContain("data-marker");
});

test("an element with no filter always renders", async () => {
  expect(await html([marked("a")], signedOut)).toContain("data-marker");
});

test("an omitted container renders none of its children", async () => {
  const container: CanvasNode = {
    key: "container-1",
    elementId: coreElementId("container"),
    props: {},
    settings: {},
    children: [marked("child")],
    filter: { mode: "omit", expression: "!user" },
  };

  expect(await html([container], signedOut)).toBe("");
  expect(await html([container], signedIn)).toContain("data-marker");
});

test("an omitted element does not call loadData", async () => {
  await html([marked("a", { mode: "include", expression: "!!user" })], signedOut);
  expect(loadInitialData).not.toHaveBeenCalled();

  await html([marked("a", { mode: "include", expression: "!!user" })], signedIn);
  expect(loadInitialData).toHaveBeenCalledTimes(1);
});

test("a throw omits the element and logs the node key, the expression and the message once", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const node = marked("a", { mode: "include", expression: "user.role === 'editor'" });

  expect(await html([node], signedOut)).not.toContain("data-marker");

  expect(error).toHaveBeenCalledTimes(1);
  const message = error.mock.calls[0].join(" ");
  expect(message).toContain("[nextpress]");
  expect(message).toContain("test:marker-a");
  expect(message).toContain("user.role === 'editor'");
  expect(message).toMatch(/role/);
});

test("an invalid stored expression omits the element and logs", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const node = marked("a", { mode: "omit", expression: "process.exit()" });

  expect(await html([node], signedIn)).not.toContain("data-marker");
  expect(error).toHaveBeenCalledTimes(1);
});

test("a cloned node keeps its filter", () => {
  const filter: NodeFilter = { mode: "omit", expression: "!user" };

  expect(cloneNode(marked("a", filter)).filter).toEqual(filter);
});

test("the filter context holds the page and user shapes, and nothing else", () => {
  expect(buildFilterContext(signedIn)).toEqual({
    page: { ...page, createdAt: "2026-01-01T00:00:00.000Z" },
    user: { userId: "u1", role: "editor", caps: ["edit_pages"] },
  });
  expect(buildFilterContext(signedOut)).not.toHaveProperty("user");
  expect(Object.keys(buildFilterContext(signedIn))).toEqual(["page", "user"]);
});

test("the request page copies templateName and specialType when present, and leaves them out when absent", () => {
  const withFields = buildFilterContext({
    ...signedOut,
    page: { ...signedOut.page, templateName: "page", specialType: "404" },
  });

  expect(withFields.page.templateName).toBe("page");
  expect(withFields.page.specialType).toBe("404");
  expect(buildFilterContext(signedOut).page).not.toHaveProperty("templateName");
  expect(buildFilterContext(signedOut).page).not.toHaveProperty("specialType");
});
