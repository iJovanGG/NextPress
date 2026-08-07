import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import type { StylesheetDeclaration } from "NextPress/head/stylesheetRegistry";
import type { PageRequestContext, RequestContext } from "NextPress/request-store/requestStore";
import { testAddon } from "../helpers/testAddon";
import { CORE_STYLESHEETS } from "NextPress/head/coreStylesheets";
import { CORE_KEY } from "NextPress/addons/types";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

const registry = () => nextpressRegistries.stylesheets;

const withStylesheets = (name: string, stylesheets: StylesheetDeclaration[]) =>
  testAddon(name, { stylesheets });

const sheet = (overrides: Partial<StylesheetDeclaration> = {}): StylesheetDeclaration => ({
  name: "base",
  location: "client",
  type: "static",
  url: "https://cdn.example/base.css",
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

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "nextpress-stylesheets-"));
  writeFileSync(path.join(dir, "pick.mjs"), 'export const pick = (c) => c.page?.pageType === "post";');
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

// An addon whose file list has a real file in the temp folder for each URL.
function withFiles(name: string, stylesheets: StylesheetDeclaration[], contents: Record<string, string>) {
  const files = Object.entries(contents).map(([url, css]) => {
    const diskPath = path.join(dir, `${name}-${path.basename(url)}`);
    writeFileSync(diskPath, css);
    return { url, diskPath };
  });
  return { ...withStylesheets(name, stylesheets), files };
}

afterEach(() => {
  registry().unregisterAddon("plugin:a");
  registry().unregisterAddon("plugin:b");
  vi.restoreAllMocks();
});

test("a valid static and a valid conditional stylesheet are accepted", () => {
  expect(
    registry().findConflicts(
      withStylesheets("a", [
        sheet({ props: { media: "print" } }),
        sheet({ name: "cond", type: "conditional", process: "file:x.mjs;function:y" }),
        sheet({ name: "fn", location: "cpanel", type: "conditional", process: () => true }),
      ])
    )
  ).toEqual([]);
});

test("each broken field rule is reported", () => {
  const conflicts = (entry: Partial<StylesheetDeclaration>) =>
    registry().findConflicts(withStylesheets("a", [entry as StylesheetDeclaration]));

  expect(conflicts({ ...sheet(), name: "" })).toEqual(["stylesheet without a name"]);
  expect(conflicts(sheet({ location: "public" as never }))).toEqual([
    'stylesheet "base": location must be "client" or "cpanel"',
  ]);
  expect(conflicts(sheet({ type: "lazy" as never }))).toEqual([
    'stylesheet "base": type must be "static" or "conditional"',
  ]);
  expect(conflicts(sheet({ type: "dynamic" as never, url: undefined, process: () => "/a.css" }))).toEqual([
    'stylesheet "base": type must be "static" or "conditional"',
  ]);
  expect(conflicts(sheet({ url: undefined }))).toEqual([
    'stylesheet "base": a static stylesheet needs a url',
  ]);
  expect(conflicts(sheet({ process: "file:x.mjs;function:y" }))).toEqual([
    'stylesheet "base": a static stylesheet does not permit process',
  ]);
  expect(conflicts(sheet({ type: "conditional" }))).toEqual([
    'stylesheet "base": process must be "file:<path>;function:<export>"',
  ]);
  expect(conflicts(sheet({ type: "conditional", process: "nope" }))).toEqual([
    'stylesheet "base": process must be "file:<path>;function:<export>"',
  ]);
  expect(conflicts(sheet({ type: "conditional", url: undefined, process: () => true }))).toEqual([
    'stylesheet "base": a conditional stylesheet needs a url',
  ]);
  expect(conflicts(sheet({ order: "1" as never }))).toEqual(['stylesheet "base": order must be a finite number']);
  expect(conflicts(sheet({ order: Infinity }))).toEqual(['stylesheet "base": order must be a finite number']);
  expect(conflicts(sheet({ order: NaN }))).toEqual(['stylesheet "base": order must be a finite number']);
  expect(conflicts(sheet({ order: -2.5 }))).toEqual([]);
  for (const locationType of ["pageType:", "pagetype:post", "post", 3]) {
    expect(conflicts(sheet({ locationType: locationType as never }))).toEqual([
      'stylesheet "base": locationType must be "" or "pageType:<name>"',
    ]);
  }
  expect(conflicts(sheet({ location: "cpanel", locationType: "pageType:post" }))).toEqual([
    'stylesheet "base": a cpanel stylesheet does not permit a pageType: locationType',
  ]);
  // The page type does not have to exist.
  expect(conflicts(sheet({ locationType: "pageType:not-registered" }))).toEqual([]);
  expect(conflicts(sheet({ props: ["media"] as never }))).toEqual([
    'stylesheet "base": props must be an object of strings',
  ]);
  expect(conflicts(sheet({ props: { media: 1 } as never }))).toEqual([
    'stylesheet "base": props.media must be a string',
  ]);
});

test("a local url without a file is reported", () => {
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  const url = "/plugin/a/style.css";
  const core = (stylesheetUrl: string) => ({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core" as const,
    dir,
    manifest: { name: CORE_KEY, stylesheets: [sheet({ url: stylesheetUrl })] },
  });

  expect(registry().findConflicts(withFiles("a", [sheet({ url })], { [url]: "a {}" }))).toEqual([]);
  expect(registry().findConflicts(withStylesheets("a", [sheet({ url: "/plugin/a/gone.css" })]))).toEqual([
    'stylesheet "base": "/plugin/a/gone.css" is not a file',
  ]);
  expect(registry().findConflicts(core("/nextpress/gone.css"))).toEqual([
    'stylesheet "base": "/nextpress/gone.css" is not a file',
  ]);
  writeFileSync(path.join(dir, "outside.css"), "a {}");
  expect(registry().findConflicts(core("/../outside.css"))).toEqual([
    'stylesheet "base": "/../outside.css" is not a file',
  ]);
});

test("props may not set rel, href or precedence", () => {
  expect(
    registry().findConflicts(
      withStylesheets("a", [sheet({ props: { rel: "x", HREF: "y", precedence: "z", media: "all" } })])
    )
  ).toEqual([
    'stylesheet "base": props.rel is set by core',
    'stylesheet "base": props.HREF is set by core',
    'stylesheet "base": props.precedence is set by core',
  ]);
});

test("props that React cannot put on a <link> are refused", () => {
  expect(
    registry().findConflicts(
      withStylesheets("a", [
        sheet({ props: { style: "x", children: "x", dangerouslySetInnerHTML: "x", key: "x", ref: "x", onload: "x", crossOrigin: "" } }),
      ])
    )
  ).toEqual([
    'stylesheet "base": props.style is not permitted',
    'stylesheet "base": props.children is not permitted',
    'stylesheet "base": props.dangerouslySetInnerHTML is not permitted',
    'stylesheet "base": props.key is not permitted',
    'stylesheet "base": props.ref is not permitted',
    'stylesheet "base": props.onload is not permitted',
  ]);
});

test("owners come in a fixed order: core, plugins by name, then the theme", async () => {
  const theme = testAddon("look", { stylesheets: [sheet({ name: "theme", url: "https://cdn.example/t.css" })] }, { type: "theme" });
  registry().register(theme);
  registry().register(withStylesheets("b", [sheet({ name: "b1", url: "https://cdn.example/b1.css" }), sheet({ name: "b2", url: "https://cdn.example/b2.css" })]));
  registry().register(withStylesheets("a", [sheet({ name: "a1", url: "https://cdn.example/a1.css" })]));

  try {
    expect((await registry().getStylesheets("client", pageContext)).map((s) => s.name)).toEqual([
      "a1",
      "b1",
      "b2",
      "theme",
    ]);
  } finally {
    registry().unregisterAddon(theme.key);
  }
});

test("a lower order comes first, and equal orders keep owner key, then declaration order", async () => {
  const theme = testAddon("look", { stylesheets: [sheet({ name: "theme", url: "https://cdn.example/t.css", order: -5 })] }, { type: "theme" });
  registry().register(theme);
  registry().register(
    withStylesheets("b", [
      sheet({ name: "b1", url: "https://cdn.example/b1.css", order: 10 }),
      sheet({ name: "b2", url: "https://cdn.example/b2.css" }),
      sheet({ name: "b3", url: "https://cdn.example/b3.css" }),
    ])
  );
  registry().register(withStylesheets("a", [sheet({ name: "a1", url: "https://cdn.example/a1.css" }), sheet({ name: "a2", url: "https://cdn.example/a2.css", order: 10 })]));

  try {
    expect((await registry().getStylesheets("client", pageContext)).map((s) => s.name)).toEqual([
      "theme",
      "a1",
      "b2",
      "b3",
      "a2",
      "b1",
    ]);
  } finally {
    registry().unregisterAddon(theme.key);
  }
});

test("the order stays the same after an addon is removed and activated again", async () => {
  const a = withStylesheets("a", [sheet({ name: "a1", url: "https://cdn.example/a1.css" }), sheet({ name: "a2", url: "https://cdn.example/a2.css", order: 5 })]);
  registry().register(a);
  registry().register(withStylesheets("b", [sheet({ name: "b1", url: "https://cdn.example/b1.css" }), sheet({ name: "b2", url: "https://cdn.example/b2.css", order: 5 })]));
  const names = async () => (await registry().getStylesheets("client", pageContext)).map((s) => s.name);

  registry().unregisterAddon("plugin:a");
  expect(await names()).toEqual(["b1", "b2"]);

  registry().register(a);
  expect(await names()).toEqual(["a1", "b1", "a2", "b2"]);
});

test("a page of a page type gets the global stylesheets and the pageType: stylesheets of that page type, in order", async () => {
  registry().register(
    withStylesheets("a", [
      sheet({ name: "posts", url: "https://cdn.example/posts.css", locationType: "pageType:post" }),
      sheet({ name: "global", url: "https://cdn.example/global.css" }),
      sheet({ name: "also-global", url: "https://cdn.example/also.css", locationType: "" }),
    ])
  );
  registry().register(
    withStylesheets("b", [sheet({ name: "first-posts", url: "https://cdn.example/first.css", locationType: "pageType:post", order: -1 })])
  );

  expect((await registry().getStylesheets("client", pageContext)).map((s) => s.name)).toEqual([
    "first-posts",
    "posts",
    "global",
    "also-global",
  ]);
});

test("a page of a different page type does not get the pageType: stylesheets", async () => {
  registry().register(
    withStylesheets("a", [
      sheet({ name: "posts", url: "https://cdn.example/posts.css", locationType: "pageType:post" }),
      sheet({ name: "global", url: "https://cdn.example/global.css" }),
    ])
  );
  const productPage = { ...pageContext, page: { ...pageContext.page, pageType: "product" } };

  expect((await registry().getStylesheets("client", productPage)).map((s) => s.name)).toEqual(["global"]);
});

test("a name is unique across both locations and owners", () => {
  registry().register(withStylesheets("a", [sheet()]));

  expect(registry().findConflicts(withStylesheets("b", [sheet({ location: "cpanel" })]))).toEqual([
    'stylesheet "base" is already registered',
  ]);
  expect(
    registry().findConflicts(withStylesheets("b", [sheet({ name: "x" }), sheet({ name: "x" })]))
  ).toEqual(["duplicate stylesheet: x"]);
  // The owner itself may register again, as a reactivation does.
  expect(registry().findConflicts(withStylesheets("a", [sheet()]))).toEqual([]);
});

test("static stylesheets of one location come back in declaration order", async () => {
  registry().register(
    withStylesheets("a", [
      sheet({ name: "one", url: "//cdn.example/one.css", props: { media: "print" } }),
      sheet({ name: "panel", location: "cpanel", url: "https://cdn.example/panel.css" }),
    ])
  );
  registry().register(withStylesheets("b", [sheet({ name: "two", url: "https://cdn.example/two.css" })]));

  expect(await registry().getStylesheets("client", pageContext)).toEqual([
    { name: "one", url: "//cdn.example/one.css?v=0f642a9b12", props: { media: "print" } },
    { name: "two", url: "https://cdn.example/two.css?v=4a3ca52809", props: {} },
  ]);
  expect(await registry().getStylesheets("cpanel", cpanelContext)).toEqual([
    { name: "panel", url: "https://cdn.example/panel.css?v=05d41132a0", props: {} },
  ]);
});

test("an old version field is ignored", async () => {
  const old = withStylesheets("a", [{ ...sheet(), version: 2 } as StylesheetDeclaration]);

  expect(registry().findConflicts(old)).toEqual([]);
  registry().register(old);
  expect((await registry().getStylesheets("client", pageContext))[0].url).toBe("https://cdn.example/base.css?v=54fea3f05e");
});

test("the hash goes before a #fragment, with & when the URL has a query", async () => {
  registry().register(
    withStylesheets("a", [
      sheet({ name: "query", url: "https://cdn.example/b.css?family=Inter" }),
      sheet({ name: "fragment", url: "https://cdn.example/c.css#top" }),
      sheet({ name: "both", url: "https://cdn.example/d.css?x=1#top" }),
    ])
  );

  expect((await registry().getStylesheets("client", pageContext)).map((s) => s.url)).toEqual([
    "https://cdn.example/b.css?family=Inter&v=a48b494e4c",
    "https://cdn.example/c.css?v=c83269514a#top",
    "https://cdn.example/d.css?x=1&v=3c8f509e92#top",
  ]);
});

test("an addon file gets the hash of its content, and a new hash after a change and a new register", async () => {
  const url = "/plugin/a/style.css";
  registry().register(withFiles("a", [sheet({ url })], { [url]: "a { color: red }" }));
  expect((await registry().getStylesheets("client", pageContext))[0].url).toBe("/plugin/a/style.css?v=2c7bc03c8b");

  registry().unregisterAddon("plugin:a");
  registry().register(withFiles("a", [sheet({ url })], { [url]: "a{}b{}" }));
  expect((await registry().getStylesheets("client", pageContext))[0].url).toBe("/plugin/a/style.css?v=711d165de0");
});

test("a change to a file in files gives a new hash", async () => {
  const url = "/plugin/a/style.css";
  const part = "/plugin/a/part.css";
  const register = async (partCss: string) => {
    registry().unregisterAddon("plugin:a");
    registry().register(withFiles("a", [sheet({ url, files: [part] })], { [url]: "a { color: red }", [part]: partCss }));
    return (await registry().getStylesheets("client", pageContext))[0].url;
  };

  const first = await register("b { color: red }");
  const second = await register("b { color: blue }");

  expect(first).toMatch(/^\/plugin\/a\/style\.css\?v=[0-9a-f]{10}$/);
  expect(first).not.toBe("/plugin/a/style.css?v=2c7bc03c8b");
  expect(second).not.toBe(first);
});

const conditional = (name: string, process: StylesheetDeclaration["process"], overrides: Partial<StylesheetDeclaration> = {}) =>
  sheet({ name, type: "conditional", url: `https://cdn.example/${name}.css`, process, ...overrides });

test("conditional entries that are on keep the cascade order among static entries", async () => {
  const slow = async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return true;
  };
  registry().register(
    withStylesheets("a", [
      conditional("slow", slow),
      sheet({ name: "static", url: "https://cdn.example/static.css" }),
      conditional("fast", async () => true),
      conditional("file", `file:${path.join(dir, "pick.mjs")};function:pick`),
    ])
  );

  expect(await registry().getStylesheets("client", pageContext)).toEqual([
    { name: "slow", url: expect.stringMatching(/^https:\/\/cdn\.example\/slow\.css\?v=/), props: {} },
    { name: "static", url: "https://cdn.example/static.css?v=25011f04ba", props: {} },
    { name: "fast", url: expect.stringMatching(/^https:\/\/cdn\.example\/fast\.css\?v=/), props: {} },
    { name: "file", url: expect.stringMatching(/^https:\/\/cdn\.example\/file\.css\?v=/), props: {} },
  ]);
});

test("conditions run in parallel and get the caller's context", async () => {
  const seen: RequestContext[] = [];
  let running = 0;
  let most = 0;
  const process = async (context: RequestContext) => {
    seen.push(context);
    most = Math.max(most, ++running);
    await new Promise((resolve) => setTimeout(resolve, 10));
    running--;
    return true;
  };
  registry().register(
    withStylesheets("a", [
      conditional("p1", process, { location: "cpanel" }),
      conditional("p2", process, { location: "cpanel" }),
    ])
  );

  await registry().getStylesheets("cpanel", cpanelContext);

  expect(most).toBe(2);
  expect(seen).toEqual([cpanelContext, cpanelContext]);
});

test("only true includes a conditional stylesheet, and a throw excludes it with a log line", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const boom = new Error("boom");
  registry().register(
    withStylesheets("a", [
      conditional("true", () => true),
      conditional("yes", () => "yes"),
      conditional("one", () => 1),
      conditional("undefined", async () => undefined),
      conditional("throws", () => {
        throw boom;
      }),
      conditional("missing", `file:${path.join(dir, "pick.mjs")};function:gone`),
    ])
  );

  expect((await registry().getStylesheets("client", pageContext)).map((s) => s.name)).toEqual(["true"]);
  expect(error).toHaveBeenCalledTimes(2);
  expect(error).toHaveBeenCalledWith('[nextpress] stylesheet "throws" from "plugin:a" threw', boom);
  expect(error.mock.calls[1][0]).toBe('[nextpress] stylesheet "missing" from "plugin:a" threw');
});

test("a register and an unregisterAddon while a condition runs do not change the result of that call", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  registry().register(
    withStylesheets("a", [
      conditional("waits", async () => (await gate, true)),
      sheet({ name: "a1", url: "https://cdn.example/a1.css" }),
    ])
  );

  const pending = registry().getStylesheets("client", pageContext);
  registry().unregisterAddon("plugin:a");
  registry().register(withStylesheets("b", [sheet({ name: "b1", url: "https://cdn.example/b1.css", order: -1 })]));
  release();

  expect((await pending).map((s) => s.name)).toEqual(["waits", "a1"]);
  expect((await registry().getStylesheets("client", pageContext)).map((s) => s.name)).toEqual(["b1"]);
});

test("unregistering an owner removes only its stylesheets", async () => {
  registry().register(withStylesheets("a", [sheet({ name: "one" }), sheet({ name: "panel", location: "cpanel" })]));
  registry().register(withStylesheets("b", [sheet({ name: "two" })]));

  registry().unregisterAddon("plugin:a");

  expect((await registry().getStylesheets("client", pageContext)).map((s) => s.name)).toEqual(["two"]);
  expect(await registry().getStylesheets("cpanel", cpanelContext)).toEqual([]);
  expect(registry().findConflicts(withStylesheets("b", [sheet({ name: "two" }), sheet({ name: "one" })]))).toEqual([]);
});

test("a core file gets the hash of its content under public/", async () => {
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  mkdirSync(path.join(dir, "public", "nextpress"), { recursive: true });
  writeFileSync(path.join(dir, "public", "nextpress", "core.css"), "a { color: red }");
  registry().register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir,
    manifest: { name: CORE_KEY, stylesheets: [sheet({ name: "core-css", url: "/nextpress/core.css" })] },
  });

  try {
    expect((await registry().getStylesheets("client", pageContext))[0].url).toBe("/nextpress/core.css?v=2c7bc03c8b");
  } finally {
    registry().unregisterAddon(CORE_KEY);
  }
});

test("core's globals come before every addon stylesheet", async () => {
  registry().register(withStylesheets("a", [sheet({ name: "a1", url: "https://cdn.example/a1.css" })]));
  // As registerCore registers it.
  registry().register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: process.cwd(),
    manifest: { name: CORE_KEY, stylesheets: CORE_STYLESHEETS },
  });

  try {
    const sheets = await registry().getStylesheets("client", pageContext);
    expect(sheets.map((s) => s.name)).toEqual(["globals", "a1"]);
  } finally {
    registry().unregisterAddon(CORE_KEY);
  }
});
