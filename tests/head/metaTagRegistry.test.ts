import { afterEach, expect, test, vi } from "vitest";
import type { MetaTagDeclaration } from "NextPress/head/metaTagRegistry";
import type { PageRequestContext, RequestContext } from "NextPress/request-store/requestStore";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

const registry = () => nextpressRegistries.metaTags;

const withTags = (name: string, metaTags: MetaTagDeclaration[]) => testAddon(name, { metaTags });

const tag = (overrides: Partial<MetaTagDeclaration> = {}): MetaTagDeclaration => ({
  location: "client",
  type: "static",
  metaType: "name",
  metaKey: "robots",
  metaValue: "all",
  ...overrides,
});

const cpanelContext: RequestContext = { requestId: "r1", data: {} };
const pageContext: PageRequestContext = {
  ...cpanelContext,
  page: {
    title: "Home",
    slug: "home",
    authorId: "u1",
    pageType: "post",
    status: "published",
    createdAt: new Date(0),
    options: {},
  },
};

afterEach(() => {
  registry().unregisterAddon("plugin:a");
  registry().unregisterAddon("plugin:b");
  vi.restoreAllMocks();
});

test("valid static and dynamic metatags are accepted", () => {
  expect(
    registry().findConflicts(
      withTags("a", [
        tag(),
        tag({ metaType: "property", metaKey: "og:title", type: "dynamic", metaValue: undefined, process: "file:x.mjs;function:y" }),
        tag({ metaType: "http-equiv", metaKey: "refresh", metaValue: "30" }),
      ])
    )
  ).toEqual([]);
});

test("each broken field rule is reported", () => {
  const conflicts = (entry: Partial<MetaTagDeclaration>) =>
    registry().findConflicts(withTags("a", [entry as MetaTagDeclaration]));

  expect(conflicts(tag({ metaKey: " " }))).toEqual(["metatag without a metaKey"]);
  expect(conflicts(tag({ metaType: "charset" as never }))).toEqual([
    'metatag "charset=robots": metaType must be "name", "property" or "http-equiv"',
  ]);
  expect(conflicts(tag({ location: "public" as never }))).toEqual([
    'metatag "name=robots": location must be "client" or "cpanel"',
  ]);
  expect(conflicts(tag({ type: "lazy" as never }))).toEqual([
    'metatag "name=robots": type must be "static" or "dynamic"',
  ]);
  expect(conflicts(tag({ metaValue: "" }))).toEqual([
    'metatag "name=robots": a static metatag needs a metaValue',
  ]);
  expect(conflicts(tag({ process: "file:x.mjs;function:y" }))).toEqual([
    'metatag "name=robots": a static metatag does not permit process',
  ]);
  expect(conflicts(tag({ type: "dynamic", process: "nope" }))).toEqual([
    'metatag "name=robots": a dynamic metatag does not permit metaValue',
    'metatag "name=robots": process must be "file:<path>;function:<export>"',
  ]);
});

test("a key another owner holds in the same location is refused, case aside", () => {
  registry().register(withTags("a", [tag()]));

  expect(registry().findConflicts(withTags("b", [tag({ metaKey: "Robots" })]))).toEqual([
    'metatag "name=Robots" in "client" is already registered',
  ]);
  expect(registry().findConflicts(withTags("b", [tag({ metaType: "property" })]))).toEqual([]);
  expect(registry().findConflicts(withTags("b", [tag({ location: "cpanel" })]))).toEqual([]);
  expect(
    registry().findConflicts(withTags("b", [tag({ metaKey: "x" }), tag({ metaKey: "X" })]))
  ).toEqual(['duplicate metatag: "name=X" in "client"']);
});

test("description and viewport stay with core in both locations, case aside", () => {
  expect(
    registry().findConflicts(
      withTags("a", [
        tag({ metaKey: "Description" }),
        tag({ metaKey: "viewport", location: "cpanel" }),
        tag({ metaType: "property", metaKey: "description" }),
      ])
    )
  ).toEqual([
    'metatag "name=Description" is reserved for core',
    'metatag "name=viewport" is reserved for core',
  ]);
});

test("metatags of one location come back in declaration order, with the author's case", async () => {
  registry().register(
    withTags("a", [
      tag({ metaKey: "Robots", metaValue: "noindex" }),
      tag({ type: "dynamic", metaType: "property", metaKey: "og:title", metaValue: undefined, process: async (c) => (c as PageRequestContext).page.title }),
      tag({ location: "cpanel", metaValue: "none" }),
    ])
  );
  registry().register(withTags("b", [tag({ metaType: "http-equiv", metaKey: "refresh", metaValue: "30" })]));

  expect(await registry().getMetaTags("client", pageContext)).toEqual([
    { metaType: "name", metaKey: "Robots", metaValue: "noindex" },
    { metaType: "property", metaKey: "og:title", metaValue: "Home" },
    { metaType: "http-equiv", metaKey: "refresh", metaValue: "30" },
  ]);
  expect(await registry().getMetaTags("cpanel", cpanelContext)).toEqual([
    { metaType: "name", metaKey: "robots", metaValue: "none" },
  ]);
});

test("a bad result is dropped quietly and a throw is dropped with a log line", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const boom = new Error("boom");
  const dynamic = (metaKey: string, process: MetaTagDeclaration["process"]) =>
    tag({ type: "dynamic", metaKey, metaValue: undefined, process });
  registry().register(
    withTags("a", [
      dynamic("empty", () => ""),
      dynamic("number", () => 3),
      dynamic("throws", () => { throw boom; }),
      tag({ metaKey: "kept" }),
    ])
  );

  expect((await registry().getMetaTags("client", pageContext)).map((t) => t.metaKey)).toEqual(["kept"]);
  expect(error).toHaveBeenCalledOnce();
  expect(error).toHaveBeenCalledWith('[nextpress] metatag "name=throws" from "plugin:a" threw', boom);
});

test("unregistering an owner removes only its metatags", async () => {
  registry().register(withTags("a", [tag(), tag({ location: "cpanel" })]));
  registry().register(withTags("b", [tag({ metaKey: "author" })]));

  registry().unregisterAddon("plugin:a");

  expect((await registry().getMetaTags("client", pageContext)).map((t) => t.metaKey)).toEqual(["author"]);
  expect(await registry().getMetaTags("cpanel", cpanelContext)).toEqual([]);
  expect(registry().findConflicts(withTags("b", [tag({ metaKey: "author" }), tag()]))).toEqual([]);
});
