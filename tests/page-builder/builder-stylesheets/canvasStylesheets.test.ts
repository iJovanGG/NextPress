import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { StylesheetDeclaration } from "NextPress/head/stylesheetRegistry";
import type { PageRequestContext } from "NextPress/request-store/requestStore";
import {
  canvasStylesheets,
  type CanvasStylesheet,
} from "NextPress/page-builder/builder-stylesheets/canvasStylesheets";
import { GET } from "../../../app/builder-stylesheets/[name]/route";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { testAddon } from "../../helpers/testAddon";
import { CORE_KEY } from "NextPress/addons/types";

vi.mock("NextPress/site-options/siteOptionsCache", () => ({ getSiteOption: async (_key: string, fallback: unknown) => fallback }));
vi.mock("NextPress/media/config", () => ({ publicUrl: (key: string) => `https://r2.example/${key}` }));

const context: PageRequestContext = {
  requestId: "r1",
  data: {},
  page: { title: "Home", slug: "home", authorId: "u1", pageType: "page", status: "published", createdAt: new Date(0), options: {} },
};

let dir: string;
const registered: string[] = [];

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "nextpress-canvas-css-"));
  mkdirSync(path.join(dir, "public", "nextpress"), { recursive: true });
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

// The cache folder is under the project root, which the tests move to the temp folder.
beforeEach(() => {
  vi.spyOn(process, "cwd").mockReturnValue(dir);
});

const cacheDir = () => path.join(dir, "temp", "builder-stylesheets");

afterEach(() => {
  rmSync(cacheDir(), { recursive: true, force: true });
  for (const key of registered.splice(0)) {
    nextpressRegistries.stylesheets.unregisterAddon(key);
    nextpressRegistries.files.unregisterAddon(key);
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.unstubAllEnvs();
});

// An addon with one client stylesheet file for each entry of `sheets`.
function register(name: string, sheets: Record<string, string>, extra: StylesheetDeclaration[] = []) {
  const files = Object.entries(sheets).map(([file, css]) => {
    const diskPath = path.join(dir, `${name}-${file}`);
    writeFileSync(diskPath, css);
    return { url: `/plugin/${name}/css/${file}`, diskPath };
  });
  const stylesheets: StylesheetDeclaration[] = [
    ...files.map((file, index) => ({
      name: `${name}-${index}`,
      location: "client" as const,
      type: "static" as const,
      url: file.url,
    })),
    ...extra,
  ];
  const addon = { ...testAddon(name, { stylesheets }), files };
  nextpressRegistries.stylesheets.register(addon);
  nextpressRegistries.files.register(addon);
  registered.push(addon.key);
}

const ROUTE_URL = /^\/builder-stylesheets\/[0-9a-f]{32}\.css$/;

function served(name: string): Promise<Response> {
  return GET(new Request(`http://localhost/builder-stylesheets/${name}`), { params: Promise.resolve({ name }) });
}

// The converted CSS, as the route serves it.
async function cssOf(sheet: CanvasStylesheet): Promise<string> {
  return (await served(sheet.url.split("/").pop()!)).text();
}

const WRAPPER = /^@scope \(\.np-canvas\) to \(\[data-builder-ui\]\) \{\n([\s\S]*)\n\}$/;

// The changed CSS of one stylesheet, without the scope wrapper, on one line.
async function canvasCss(css: string): Promise<string> {
  register("a", { "style.css": css });
  const [sheet] = (await canvasStylesheets(context)).stylesheets;
  const converted = await cssOf(sheet);
  return (WRAPPER.exec(converted)?.[1] ?? `NOT WRAPPED: ${converted}`).replace(/\s+/g, " ").trim();
}

test("a miss writes the file, and the route serves it with the CSS type and the immutable cache header", async () => {
  register("a", { "style.css": "a { color: red }" });
  const [sheet] = (await canvasStylesheets(context)).stylesheets;
  expect(sheet).toEqual({ name: "a-0", url: expect.stringMatching(ROUTE_URL), conditional: false });
  expect(readdirSync(cacheDir())).toEqual([sheet.url.split("/").pop()]);

  const response = await served(sheet.url.split("/").pop()!);
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toBe("text/css; charset=utf-8");
  expect(response.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
  expect(await response.text()).toMatch(WRAPPER);
});

test("a second builder load in development converts the stylesheet again", async () => {
  const fetch = vi.fn(async () => new Response("a { color: red }"));
  vi.stubGlobal("fetch", fetch);
  register("a", {}, [{ name: "font", location: "client", type: "static", url: "https://cdn.example/font.css" }]);
  await canvasStylesheets(context);
  await canvasStylesheets(context);

  expect(fetch).toHaveBeenCalledTimes(2);
});

test("a second builder load in production makes no fetch call and does not change the file", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const fetch = vi.fn(async () => new Response("a { color: red }"));
  vi.stubGlobal("fetch", fetch);
  register("a", {}, [{ name: "font", location: "client", type: "static", url: "https://cdn.example/font.css" }]);
  const [first] = (await canvasStylesheets(context)).stylesheets;
  const file = path.join(cacheDir(), first.url.split("/").pop()!);
  const written = statSync(file).mtimeMs;

  const [second] = (await canvasStylesheets(context)).stylesheets;
  expect(second).toEqual(first);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(statSync(file).mtimeMs).toBe(written);
  expect(readdirSync(cacheDir())).toHaveLength(1);
});

test("a new registry hash gives a new key", async () => {
  register("a", { "style.css": "a { color: red }" });
  const [before] = (await canvasStylesheets(context)).stylesheets;
  // A second activation of the addon after an edit of the file.
  register("a", { "style.css": "a { color: blue }" });
  const [after] = (await canvasStylesheets(context)).stylesheets;

  expect(after.url).toMatch(ROUTE_URL);
  expect(after.url).not.toBe(before.url);
  expect(await cssOf(after)).toContain("color: #00f");
  expect(readdirSync(cacheDir())).toHaveLength(2);
});

test.each([
  ["a name that is not a key", "style.css"],
  ["an uppercase key", `${"A".repeat(32)}.css`],
  ["a short key", `${"a".repeat(31)}.css`],
  ["a key without .css", "a".repeat(32)],
  ["a path out of the folder", `..%2F${"a".repeat(32)}.css`],
  ["a missing file", `${"a".repeat(32)}.css`],
])("the route gives a 404 for %s", async (_label, name) => {
  mkdirSync(cacheDir(), { recursive: true });
  expect((await served(name)).status).toBe(404);
});

test("two builder loads at the same time give one download and one written file", async () => {
  const fetch = vi.fn(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return new Response("a { color: red }");
  });
  vi.stubGlobal("fetch", fetch);
  register("a", {}, [{ name: "font", location: "client", type: "static", url: "https://cdn.example/font.css" }]);

  const [first, second] = await Promise.all([canvasStylesheets(context), canvasStylesheets(context)]);
  expect(second.stylesheets).toEqual(first.stylesheets);
  expect(first.stylesheets).toHaveLength(1);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(readdirSync(cacheDir())).toEqual([first.stylesheets[0].url.split("/").pop()]);
});

test("after a failed download, the next builder load tries again", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response("down", { status: 503 }))
    .mockResolvedValueOnce(new Response("a { color: red }"));
  vi.stubGlobal("fetch", fetch);
  register("a", {}, [{ name: "font", location: "client", type: "static", url: "https://cdn.example/font.css" }]);

  expect((await canvasStylesheets(context)).stylesheets).toEqual([]);
  const [sheet] = (await canvasStylesheets(context)).stylesheets;
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(sheet.name).toBe("font");
  expect(await cssOf(sheet)).toContain("color: red");
});

test.each([
  ["(max-width: 767px)", "@container (width <= 767px)"],
  ["(width >= 48rem)", "@container (width >= 48rem)"],
  ["(min-width: 400px) and (max-height: 900px)", "@container (width >= 400px) and (height <= 900px)"],
  ["(orientation: portrait)", "@container (orientation: portrait)"],
  ["screen and (max-width: 767px)", "@container (width <= 767px)"],
  ["all and (max-width: 767px)", "@container (width <= 767px)"],
  ["(max-width: 500px), (min-width: 1400px)", "@container (width <= 500px) or (width >= 1400px)"],
  ["(prefers-color-scheme: dark)", "@media (prefers-color-scheme: dark)"],
  ["screen and (hover: hover)", "@media (hover: hover)"],
])("@media %s becomes %s", async (query, prelude) => {
  expect(await canvasCss(`@media ${query} { a { color: red } }`)).toBe(`${prelude} { a { color: red; } }`);
});

test.each([
  ["(hover: hover)", "@media (hover: hover)"],
  ["(min-width: 40rem)", "@container (width >= 40rem)"],
])("a var() inside @media %s is kept", async (query, prelude) => {
  expect(await canvasCss(`@media ${query} { a { color: var(--x); width: calc(var(--y) * 2) } }`)).toBe(
    `${prelude} { a { color: var(--x); width: calc(var(--y) * 2); } }`
  );
});

test("a mixed query becomes a @container inside a @media", async () => {
  expect(await canvasCss("@media (hover: hover) and (max-width: 767px) { a { color: red } }")).toBe(
    "@media (hover: hover) { @container (width <= 767px) { a { color: red; } } }"
  );
});

test("a list with a mixed query gives one block for each query", async () => {
  expect(await canvasCss("@media (hover: hover), (max-width: 500px) { a { color: red } }")).toBe(
    "@media (hover: hover) { a { color: red; } } @container (width <= 500px) { a { color: red; } }"
  );
});

test.each(["print", "print and (max-width: 767px)"])("@media %s removes the block", async (query) => {
  expect(await canvasCss(`@media ${query} { a { color: red } } b { color: blue }`)).toBe("b { color: #00f; }");
});

test("@media not print keeps the block", async () => {
  expect(await canvasCss("@media not print { a { color: red } }")).toBe("a { color: red; }");
});

test("a print query in a list is dropped from the list", async () => {
  expect(await canvasCss("@media print, (max-width: 767px) { a { color: red } }")).toBe(
    "@container (width <= 767px) { a { color: red; } }"
  );
});

test("a @media nested in another rule changes too", async () => {
  expect(await canvasCss("@supports (display: grid) { @media (max-width: 767px) { a { color: red } } }")).toBe(
    "@supports (display: grid) { @container (width <= 767px) { a { color: red; } } }"
  );
});

test("viewport units become container units", async () => {
  expect(
    await canvasCss(
      "a { width: 50vw; height: 100dvh; min-height: 100svh; max-width: 10lvw; margin: 1vi 2vb; top: 3vmin; left: calc(100vmax - 2rem) }"
    )
  ).toBe(
    "a { width: 50cqw; max-width: 10cqw; height: 100cqh; min-height: 100cqh; margin: 1cqi 2cqb; top: 3cqmin; left: calc(100cqmax - 2rem); }"
  );
});

test("a relative url() becomes absolute from the stylesheet's URL", async () => {
  expect(
    await canvasCss(
      'a { background: url(img/a.png) } b { background: url("../b.png") } c { background: url(/c.png) } d { background: url(data:image/png;base64,AA==) }'
    )
  ).toBe(
    'a { background: url("/plugin/a/css/img/a.png"); } b { background: url("/plugin/a/b.png"); } ' +
      'c { background: url("/c.png"); } d { background: url("data:image/png;base64,AA=="); }'
  );
});

// An addon with the client stylesheet `style.css` and other files it can import.
async function importingSheet(style: string, files: Record<string, string> = {}): Promise<string> {
  const all = Object.entries({ "style.css": style, ...files }).map(([file, css]) => {
    const diskPath = path.join(dir, `i-${file.replaceAll("/", "-")}`);
    writeFileSync(diskPath, css);
    return { url: `/plugin/i/css/${file}`, diskPath };
  });
  const addon = {
    ...testAddon("i", { stylesheets: [{ name: "main", location: "client", type: "static", url: all[0].url }] }),
    files: all,
  };
  nextpressRegistries.stylesheets.register(addon);
  nextpressRegistries.files.register(addon);
  registered.push(addon.key);
  const [sheet] = (await canvasStylesheets(context)).stylesheets;
  return cssOf(sheet);
}

const IMPORT = /^@import "(\/builder-stylesheets\/[0-9a-f]{32}\.css)"([^;]*);$/gm;

// The route URL and the rest of the line of each @import.
const importsOf = (css: string) => [...css.matchAll(IMPORT)].map(([, url, rest]) => ({ url, rest: rest.trim() }));

const routeCss = async (url: string) => (await served(url.split("/").pop()!)).text();

test("an @import becomes an @import of the converted child at the top of the file", async () => {
  const css = await importingSheet('@import "other.css";\na { color: red }', { "other.css": "b { width: 10vw }" });
  const [child] = importsOf(css);
  expect(css.startsWith(`@import "${child.url}";\n@scope (.np-canvas)`)).toBe(true);
  expect(css).toContain("a {");
  expect(await routeCss(child.url)).toMatch(/^@scope \(\.np-canvas\) to \(\[data-builder-ui\]\) \{\n\s*b \{\s*width: 10cqw;/);
});

test("a nested import is followed, and a cycle is removed with a warning", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const css = await importingSheet('@import "sub/b.css";', {
    "sub/b.css": '@import "../c.css";\n.b { color: red }',
    "c.css": '@import "sub/b.css";\n.c { color: red }',
  });
  const [b] = importsOf(css);
  const bCss = await routeCss(b.url);
  expect(bCss).toContain(".b {");
  const [c] = importsOf(bCss);
  const cCss = await routeCss(c.url);
  expect(cCss).toContain(".c {");
  expect(importsOf(cCss)).toEqual([]);
  expect(warn).toHaveBeenCalledWith(expect.stringMatching(/stylesheet "main".*\/plugin\/i\/css\/sub\/b\.css/));
});

test("a media list becomes a container query in the child, and supports() and layer() stay", async () => {
  const css = await importingSheet(
    '@import url("wide.css") layer(base.x) supports(display: grid) screen and (min-width: 768px);\n' +
      "@import 'plain.css' layer;",
    {
      "wide.css": '@import "print.css" (max-width: 1200px);\n.wide { color: red }',
      "print.css": ".print { color: red }",
      "plain.css": ".plain { color: red }",
    }
  );
  const [wide, plain] = importsOf(css);
  expect(wide.rest).toBe("layer(base.x) supports(display: grid)");
  expect(plain.rest).toBe("layer");
  expect(await routeCss(plain.url)).not.toContain("@container");

  const wideCss = await routeCss(wide.url);
  expect(wideCss.replace(/\s+/g, " ")).toContain("@container (width >= 768px) { .wide { color: red; } }");
  const [print] = importsOf(wideCss);
  expect(print.rest).toBe("");
  expect((await routeCss(print.url)).replace(/\s+/g, " ")).toContain(
    "@container (width >= 768px) { @container (width <= 1200px) { .print { color: red; } } }"
  );
});

test("a relative url() in an imported file is absolute from that file", async () => {
  const fetch = vi.fn(async () => new Response(".font { src: url(fonts/x.woff2) }"));
  vi.stubGlobal("fetch", fetch);
  const css = await importingSheet('@import "sub/b.css";\n@import "https://cdn.example/css/font.css";', {
    "sub/b.css": ".b { background: url(../img/b.png) }",
  });
  const [b, font] = importsOf(css);
  expect(await routeCss(b.url)).toContain('url("/plugin/i/css/img/b.png")');
  expect(await routeCss(font.url)).toContain('url("https://cdn.example/css/fonts/x.woff2")');
});

test("a local import is an addon file of any addon, then a file under public/, then a download from the site", async () => {
  vi.stubEnv("DOMAIN_URL", "http://site.example");
  vi.stubEnv("BETTER_AUTH_SECRET", "secret");
  const fetch = vi.fn(async () => new Response(".served { color: red }"));
  vi.stubGlobal("fetch", fetch);
  register("other", { "shared.css": ".other-addon { color: red }" });
  mkdirSync(path.join(dir, "public", "core"), { recursive: true });
  writeFileSync(path.join(dir, "public", "core", "base.css"), ".public { color: red }");
  // A file under public/ with the URL of another addon's file: the addon file wins.
  mkdirSync(path.join(dir, "public", "plugin", "other", "css"), { recursive: true });
  writeFileSync(path.join(dir, "public", "plugin", "other", "css", "shared.css"), ".wrong { color: red }");

  const css = await importingSheet(
    '@import "/plugin/other/css/shared.css";\n@import "/core/base.css";\n@import "/api/theme.css?x=1";'
  );
  const [addonFile, publicFile, served] = await Promise.all(importsOf(css).map(({ url }) => routeCss(url)));
  expect(addonFile).toContain(".other-addon");
  expect(publicFile).toContain(".public");
  expect(served).toContain(".served");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith("http://site.example/api/theme.css?x=1", expect.not.objectContaining({ headers: expect.anything() }));
});

test("a failed import is removed with a warning, and the rest of the file is converted", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async () => new Response("gone", { status: 404 })));
  const css = await importingSheet(
    '@import "https://cdn.example/gone.css";\n@import "ok.css";\na { width: 10vw }',
    { "ok.css": ".ok { color: red }" }
  );
  expect(importsOf(css)).toHaveLength(1);
  expect(await routeCss(importsOf(css)[0].url)).toContain(".ok");
  expect(css).toContain("width: 10cqw");
  expect(warn).toHaveBeenCalledWith(expect.stringMatching(/stylesheet "main".*https:\/\/cdn\.example\/gone\.css/));
});

test("after a failed import, the next builder load tries the import again", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response("down", { status: 503 }))
    .mockResolvedValueOnce(new Response(".font { color: red }"));
  vi.stubGlobal("fetch", fetch);
  const failed = await importingSheet('@import "https://cdn.example/font.css";\na { color: red }');
  expect(importsOf(failed)).toEqual([]);

  const [sheet] = (await canvasStylesheets(context)).stylesheets;
  const css = await cssOf(sheet);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(importsOf(css)).toHaveLength(1);
  expect(await routeCss(importsOf(css)[0].url)).toContain(".font");
});

test("two top-level stylesheets with the same content each get their own imported file", async () => {
  mkdirSync(path.join(dir, "public", "core"), { recursive: true });
  writeFileSync(path.join(dir, "public", "core", "base.css"), ".public { color: red }");
  register("a", { "1.css": '@import "/core/base.css";', "2.css": '@import "/core/base.css";' });
  const sheets = (await canvasStylesheets(context)).stylesheets;
  const [first, second] = await Promise.all(sheets.map(async (sheet) => importsOf(await cssOf(sheet))[0].url));
  expect(first).not.toBe(second);
  expect(readdirSync(cacheDir())).toHaveLength(4);
});

test("an import of the top-level stylesheet is a cycle at once", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const css = await importingSheet('@import "b.css";\n.a { color: red }', { "b.css": '@import "style.css";\n.b { color: red }' });
  const bCss = await routeCss(importsOf(css)[0].url);
  expect(bCss).toContain(".b {");
  expect(importsOf(bCss)).toEqual([]);
  expect(warn).toHaveBeenCalledWith(expect.stringMatching(/stylesheet "main".*\/plugin\/i\/css\/style\.css/));
});

test("a @layer statement before the imports stays before them", async () => {
  const css = await importingSheet('@layer base, theme;\n@import "t.css" layer(theme);\n@layer late;\n.a { color: red }', {
    "t.css": ".t { color: red }",
  });
  const [theme] = importsOf(css);
  expect(css.startsWith(`@layer base, theme;\n@import "${theme.url}" layer(theme);\n`)).toBe(true);
  expect(css.indexOf("@layer late")).toBeGreaterThan(css.indexOf("@scope"));
});

test("a protocol-relative import in a local file is downloaded over https", async () => {
  const fetch = vi.fn(async () => new Response(".cdn { color: red }"));
  vi.stubGlobal("fetch", fetch);
  const css = await importingSheet('@import "//cdn.example/x.css";');
  expect(fetch).toHaveBeenCalledWith("https://cdn.example/x.css", expect.anything());
  expect(await routeCss(importsOf(css)[0].url)).toContain(".cdn");
});

test.each([
  ["html", ":scope"],
  ["body", ":scope"],
  [":root", ":scope"],
  ["html body .x", ":scope .x"],
  ["body.dark .x", ":scope.dark .x"],
  ["html > body p", ":scope p"],
  [".x html", ".x html"],
  ["p", "p"],
])("the selector %s becomes %s", async (selector, result) => {
  expect(await canvasCss(`${selector} { color: red }`)).toBe(`${result} { color: red; }`);
});

test("a bad rule is removed with a warning that names the stylesheet, the file and the line", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(await canvasCss("a { color: red }\n@media (max-width: { b { color: red } }\nc { color: blue }")).toContain(
    "a { color: red; }"
  );
  expect(warn).toHaveBeenCalledWith(expect.stringMatching(/stylesheet "a-0".*style\.css:2/));
});

test("@keyframes and @font-face stay in the CSS", async () => {
  expect(
    await canvasCss("@keyframes pulse { from { opacity: 1 } to { opacity: 0.5 } } @font-face { font-family: X; src: url(x.woff2) }")
  ).toBe(
    '@keyframes pulse { from { opacity: 1; } to { opacity: .5; } } @font-face { font-family: X; src: url("/plugin/a/css/x.woff2"); }'
  );
});

test("an outside stylesheet is downloaded, and its url() is absolute from its own URL", async () => {
  const fetch = vi.fn(async () => new Response("a { background: url(img.png) }"));
  vi.stubGlobal("fetch", fetch);
  register("a", {}, [{ name: "font", location: "client", type: "static", url: "https://cdn.example/css/font.css" }]);
  const [sheet] = (await canvasStylesheets(context)).stylesheets;
  expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/cdn\.example\/css\/font\.css\?v=[0-9a-f]{10}$/), expect.anything());
  expect(await cssOf(sheet)).toContain('url("https://cdn.example/css/img.png")');
});

test("a failed download skips that stylesheet only, with a warning", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async () => new Response("gone", { status: 404 })));
  register("a", { "style.css": "a { color: red }" }, [
    { name: "font", location: "client", type: "static", url: "https://cdn.example/font.css" },
  ]);
  expect(((await canvasStylesheets(context)).stylesheets).map((sheet) => sheet.name)).toEqual(["a-0"]);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('stylesheet "font"'));
});

test("a download that throws skips that stylesheet only", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("timeout"))));
  register("a", { "style.css": "a { color: red }" }, [
    { name: "font", location: "client", type: "static", url: "https://cdn.example/font.css" },
  ]);
  expect(((await canvasStylesheets(context)).stylesheets).map((sheet) => sheet.name)).toEqual(["a-0"]);
});

test("a core URL is read from the disk under public/", async () => {
  writeFileSync(path.join(dir, "public", "nextpress", "core.css"), "a { color: red }");
  nextpressRegistries.stylesheets.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir,
    manifest: { name: CORE_KEY, stylesheets: [{ name: "core", location: "client", type: "static", url: "/nextpress/core.css" }] },
  });
  registered.push(CORE_KEY);
  const [sheet] = (await canvasStylesheets(context)).stylesheets;
  expect(sheet).toEqual({ name: "core", url: expect.stringMatching(ROUTE_URL), conditional: false });
  expect(await cssOf(sheet)).toContain("a {");
});

test("an element stylesheet URL that leaves public/ is skipped with a warning", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  writeFileSync(path.join(dir, "secret.css"), "a { color: red }");
  const addon = testAddon("o", {
    pageElements: [{ name: "out", clientRenderFile: "/plugin/o/out.mjs", stylesheet: "/../secret.css" }],
  });
  nextpressRegistries.elements.register(addon);
  registeredElements.push(addon.key);
  expect((await canvasStylesheets(context)).stylesheets).toEqual([]);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('stylesheet "o:out"'));
});

test("the stylesheets come in registry order: owners by key, each in its own order", async () => {
  register("b", { "1.css": "a { color: red }", "2.css": "a { color: red }" });
  register("a", { "1.css": "a { color: red }" });
  expect(((await canvasStylesheets(context)).stylesheets).map((sheet) => sheet.name)).toEqual(["a-0", "b-0", "b-1"]);
});

test("every client entry comes in the order of the public page, also a conditional entry that is off, then the element stylesheets", async () => {
  const files = ["member", "base", "guest"].map((name) => {
    const diskPath = path.join(dir, `c-${name}.css`);
    writeFileSync(diskPath, `.${name} { color: red }`);
    return { url: `/plugin/c/${name}.css`, diskPath };
  });
  const addon = {
    ...testAddon("c", {
      stylesheets: [
        { name: "member", location: "client", type: "conditional", url: files[0].url, process: (request) => request.user !== undefined },
        { name: "base", location: "client", type: "static", url: files[1].url },
        { name: "guest", location: "client", type: "conditional", url: files[2].url, process: () => true },
      ],
    }),
    files,
  };
  nextpressRegistries.stylesheets.register(addon);
  nextpressRegistries.files.register(addon);
  registered.push(addon.key);
  registerElements("e", { badge: "a { color: red }" });

  const guest = await canvasStylesheets(context);
  const member = await canvasStylesheets({ ...context, user: { userId: "u1", role: "editor", caps: new Set() } });

  expect(guest.stylesheets.map(({ name, conditional }) => [name, conditional])).toEqual([
    ["member", true],
    ["base", false],
    ["guest", true],
    ["e:badge", false],
  ]);
  expect(guest.stylesheets.every((sheet) => ROUTE_URL.test(sheet.url))).toBe(true);
  expect(await cssOf(guest.stylesheets[0])).toContain(".member");
  expect(guest.on).toEqual(["guest"]);
  expect(member.on).toEqual(["member", "guest"]);
});

test("the builder load gives the pageType: entries of the edited page's page type only", async () => {
  const files = ["page", "product", "product-on"].map((name) => {
    const diskPath = path.join(dir, `t-${name}.css`);
    writeFileSync(diskPath, `.${name} { color: red }`);
    return { url: `/plugin/t/${name}.css`, diskPath };
  });
  const addon = {
    ...testAddon("t", {
      stylesheets: [
        { name: "for-page", location: "client", type: "static", url: files[0].url, locationType: "pageType:page" },
        { name: "for-product", location: "client", type: "static", url: files[1].url, locationType: "pageType:product" },
        {
          name: "product-on",
          location: "client",
          type: "conditional",
          url: files[2].url,
          locationType: "pageType:product",
          process: () => true,
        },
      ],
    }),
    files,
  };
  nextpressRegistries.stylesheets.register(addon);
  nextpressRegistries.files.register(addon);
  registered.push(addon.key);

  const result = await canvasStylesheets(context);
  expect(result.stylesheets.map((sheet) => sheet.name)).toEqual(["for-page"]);
  expect(result.on).toEqual([]);
});

// An addon with one client element for each stylesheet of `sheets`.
function registerElements(name: string, sheets: Record<string, string>) {
  const files = Object.entries(sheets).map(([element, css]) => {
    const diskPath = path.join(dir, `${name}-${element}.css`);
    writeFileSync(diskPath, css);
    return { url: `/plugin/${name}/${element}.css`, diskPath };
  });
  const pageElements = Object.keys(sheets).map((element, index) => ({
    name: element,
    clientRenderFile: `/plugin/${name}/${element}.mjs`,
    stylesheet: files[index].url,
  }));
  const addon = { ...testAddon(name, { pageElements }), files };
  nextpressRegistries.elements.register(addon);
  nextpressRegistries.files.register(addon);
  registeredElements.push(addon.key);
}

const registeredElements: string[] = [];

afterEach(() => {
  for (const key of registeredElements.splice(0)) {
    nextpressRegistries.elements.unregisterAddon(key);
    nextpressRegistries.files.unregisterAddon(key);
  }
});

test("the element stylesheets come after the client stylesheets, in registration order", async () => {
  registerElements("z", { card: "@media (max-width: 767px) { .card { color: red } }", plain: "a { color: red }" });
  registerElements("e", { badge: "a { color: red }" });
  register("a", { "style.css": "a { color: red }" });
  const sheets = (await canvasStylesheets(context)).stylesheets;
  expect(sheets.map((sheet) => sheet.name)).toEqual(["a-0", "z:card", "z:plain", "e:badge"]);
  const card = await cssOf(sheets[1]);
  expect(card).toMatch(WRAPPER);
  expect(card).toContain("@container (width <= 767px)");
});

const LAYOUT_PATH = { path: "template/0a1b.css?v=abc123" };

test("a saved layout stylesheet is downloaded from its public URL, changed, and comes after the element stylesheets", async () => {
  const fetch = vi.fn(async () => new Response(".layout { width: 50vw; background: url(img/a.png) }"));
  vi.stubGlobal("fetch", fetch);
  register("a", { "style.css": "a { color: red }" });
  registerElements("e", { badge: "a { color: red }" });

  const { stylesheets } = await canvasStylesheets(context, LAYOUT_PATH);

  expect(fetch).toHaveBeenCalledWith("https://r2.example/template/0a1b.css?v=abc123", expect.anything());
  expect(stylesheets.map((sheet) => sheet.name)).toEqual(["a-0", "e:badge", "layout"]);
  expect(stylesheets[2]).toEqual({ name: "layout", url: expect.stringMatching(ROUTE_URL), conditional: false });
  const css = await cssOf(stylesheets[2]);
  expect(css).toMatch(WRAPPER);
  expect(css).toContain("width: 50cqw");
  expect(css).toContain('url("https://r2.example/template/img/a.png")');
});

test("a new ?v hash of the saved layout stylesheet gives a new file", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(".layout { color: red }")));
  const [before] = (await canvasStylesheets(context, { path: "template/0a1b.css?v=one" })).stylesheets;
  const [after] = (await canvasStylesheets(context, { path: "template/0a1b.css?v=two" })).stylesheets;
  expect(after.url).not.toBe(before.url);
});

test("compiled layout CSS is changed like a stylesheet, with no download", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const { stylesheets } = await canvasStylesheets(context, {
    content: "@media (max-width:767px){.layout{color:red}}.hero{background:url(img/a.png);width:10vw}",
  });

  expect(fetch).not.toHaveBeenCalled();
  expect(stylesheets).toEqual([{ name: "layout", url: expect.stringMatching(ROUTE_URL), conditional: false }]);
  const css = (await cssOf(stylesheets[0])).replace(/\s+/g, " ");
  expect(css).toMatch(/^@scope \(\.np-canvas\)/);
  expect(css).toContain("@container (width <= 767px)");
  expect(css).toContain("width: 10cqw");
  expect(css).toContain('url("/img/a.png")');
});

test("compiled layout CSS: the same text gives the same file, a changed text a new one", async () => {
  const same = async (content: string) => (await canvasStylesheets(context, { content })).stylesheets[0].url;
  const first = await same(".a{color:red}");
  expect(await same(".a{color:red}")).toBe(first);
  expect(await same(".a{color:blue}")).not.toBe(first);
  expect(readdirSync(cacheDir())).toHaveLength(2);
});

test("a layout stylesheet that cannot be read is skipped with a warning, and the rest stay", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async () => new Response("gone", { status: 404 })));
  register("a", { "style.css": "a { color: red }" });

  const { stylesheets } = await canvasStylesheets(context, LAYOUT_PATH);

  expect(stylesheets.map((sheet) => sheet.name)).toEqual(["a-0"]);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('stylesheet "layout"'));
});

test("a layout stylesheet that throws is skipped with a warning", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("timeout"))));
  expect((await canvasStylesheets(context, LAYOUT_PATH)).stylesheets).toEqual([]);
  expect(warn).toHaveBeenCalled();
});

test("without a layout stylesheet there is no layout entry", async () => {
  expect((await canvasStylesheets(context)).stylesheets).toEqual([]);
});

// An addon whose elements all require the shared stylesheet at `hash`, each with its own stylesheet too.
function registerRequiring(name: string, elements: string[], hash: string) {
  const shared = path.join(dir, `${name}-shared.css`);
  writeFileSync(shared, "@media (max-width: 767px) { .shared { color: red } }");
  const own = path.join(dir, `${name}-own.css`);
  writeFileSync(own, "a { color: red }");
  const files = [
    { url: `/plugin/${name}/shared.css`, diskPath: shared },
    { url: `/plugin/${name}/own.css`, diskPath: own },
  ];
  const pageElements = elements.map((element) => ({
    name: element,
    clientRenderFile: `/plugin/${name}/${element}.mjs`,
    stylesheet: `/plugin/${name}/own.css`,
    requiredStylesheets: [{ url: `/plugin/${name}/shared.css?v=${hash}`, hash }],
  }));
  const addon = { ...testAddon(name, { pageElements }), files };
  nextpressRegistries.elements.register(addon);
  nextpressRegistries.files.register(addon);
  registeredElements.push(addon.key);
}

test("each required stylesheet comes once, after the client stylesheets and before the element stylesheets, named by its URL", async () => {
  register("a", { "style.css": "a { color: red }" });
  registerRequiring("r", ["one", "two"], "1");

  const sheets = (await canvasStylesheets(context)).stylesheets;
  expect(sheets.map(({ name, conditional }) => [name, conditional])).toEqual([
    ["a-0", false],
    ["/plugin/r/shared.css", false],
    ["r:one", false],
    ["r:two", false],
  ]);
  const shared = await cssOf(sheets[1]);
  expect(shared).toMatch(WRAPPER);
  expect(shared).toContain("@container (width <= 767px)");
});

test("a new required stylesheet hash gives a new converted file", async () => {
  registerRequiring("r", ["one"], "1");
  const first = (await canvasStylesheets(context)).stylesheets[0].url;
  nextpressRegistries.elements.unregisterAddon("plugin:r");
  registerRequiring("r", ["one"], "2");
  const second = (await canvasStylesheets(context)).stylesheets[0].url;

  expect(first).toMatch(ROUTE_URL);
  expect(second).toMatch(ROUTE_URL);
  expect(second).not.toBe(first);
});
