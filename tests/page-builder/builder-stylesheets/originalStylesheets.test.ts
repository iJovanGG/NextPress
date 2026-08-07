import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { originalStylesheets } from "NextPress/page-builder/builder-stylesheets/originalStylesheets";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { testAddon } from "../../helpers/testAddon";

vi.mock("NextPress/site-options/siteOptionsCache", () => ({ getSiteOption: async (_key: string, fallback: unknown) => fallback }));

let dir: string;
const registered: string[] = [];

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "nextpress-original-css-"));
  mkdirSync(path.join(dir, "public", "nextpress"), { recursive: true });
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  vi.spyOn(process, "cwd").mockReturnValue(dir);
});
afterEach(() => {
  for (const key of registered.splice(0)) {
    nextpressRegistries.stylesheets.unregisterAddon(key);
    nextpressRegistries.files.unregisterAddon(key);
  }
  vi.restoreAllMocks();
});

// An addon with one client stylesheet for each entry of `sheets`, and the files it imports.
function register(name: string, sheets: Record<string, string>) {
  const files = Object.entries(sheets).map(([file, css]) => {
    const diskPath = path.join(dir, `${name}-${file}`);
    writeFileSync(diskPath, css);
    return { url: `/plugin/${name}/css/${file}`, diskPath };
  });
  const stylesheets = files
    .filter((file) => !file.url.includes("part"))
    .map((file, index) => ({ name: `${name}-${index}`, location: "client" as const, type: "static" as const, url: file.url }));
  const addon = { ...testAddon(name, { stylesheets }), files };
  nextpressRegistries.stylesheets.register(addon);
  nextpressRegistries.files.register(addon);
  registered.push(addon.key);
}

test("gives the CSS of the author, not the canvas form", async () => {
  register("a", { "style.css": "@media (max-width: 767px) { .x { padding: 4px } }\n:root { --a: 1 }" });

  const [sheet] = await originalStylesheets("page");

  expect(sheet).toEqual({ name: "a-0", css: expect.stringContaining("@media (max-width: 767px)") });
  expect(sheet.css).toContain(":root { --a: 1 }");
  expect(sheet.css).not.toContain("@scope");
  expect(sheet.css).not.toContain("cqw");
});

test("replaces an @import with the imported file, under its media query", async () => {
  register("a", {
    "style.css": '@import "part-one.css";\n@import url(part-two.css) (max-width: 600px);\n.main { color: red }',
    "part-one.css": ".one { color: blue }",
    "part-two.css": ".two { color: green }",
  });

  const [sheet] = await originalStylesheets("page");

  expect(sheet.css).not.toContain("@import");
  expect(sheet.css.indexOf(".one")).toBeLessThan(sheet.css.indexOf(".main"));
  expect(sheet.css).toContain("@media (max-width: 600px) {\n.two { color: green }\n}");
});

test("an import loop ends, and a file that cannot be read is left out", async () => {
  register("a", { "style.css": '@import "style.css";\n.main { color: red }' });
  register("b", { "style.css": ".b { color: red }" });
  rmSync(path.join(dir, "b-style.css"));

  const sheets = await originalStylesheets("page");

  expect(sheets.map((sheet) => sheet.name)).toEqual(["a-0"]);
  expect(sheets[0].css).toContain(".main");
});

test("each required stylesheet comes once, before the element stylesheets, named by its URL, with its imports inlined", async () => {
  register("a", { "style.css": ".a { color: red }" });
  const file = (name: string, css: string) => {
    const diskPath = path.join(dir, `r-${name}`);
    writeFileSync(diskPath, css);
    return { url: `/plugin/r/${name}`, diskPath };
  };
  const files = [
    file("shared.css", '@import "part.css";\n.shared { color: red }'),
    file("part.css", ".part { color: blue }"),
    file("own.css", ".own { color: green }"),
  ];
  const required = [{ url: "/plugin/r/shared.css?v=1", hash: "1" }];
  const addon = {
    ...testAddon("r", {
      pageElements: ["one", "two"].map((name) => ({
        name,
        clientRenderFile: `/plugin/r/${name}.mjs`,
        stylesheet: "/plugin/r/own.css",
        requiredStylesheets: required,
      })),
    }),
    files,
  };
  nextpressRegistries.elements.register(addon);
  nextpressRegistries.files.register(addon);

  try {
    const sheets = await originalStylesheets("page");

    expect(sheets.map((sheet) => sheet.name)).toEqual(["a-0", "/plugin/r/shared.css", "r:one", "r:two"]);
    expect(sheets[1].css).not.toContain("@import");
    expect(sheets[1].css.indexOf(".part")).toBeLessThan(sheets[1].css.indexOf(".shared"));
  } finally {
    nextpressRegistries.elements.unregisterAddon(addon.key);
    nextpressRegistries.files.unregisterAddon(addon.key);
  }
});
