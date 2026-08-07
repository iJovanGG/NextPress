import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { buildGlobals } from "../../scripts/build-globals.mjs";

let dir: string;
let css: string;

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "np-globals-"));
  const to = path.join(dir, "globals.css");
  await buildGlobals(to);
  css = await readFile(to, "utf8");
}, 60_000);

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

test("a class of a core element is in the page stylesheet", () => {
  expect(css).toContain(String.raw`.w-\[32rem\]`);
});

test("a class of the core theme parts and the cpanel bar is in it", () => {
  expect(css).toContain(".h-8");
  expect(css).toContain(String.raw`.z-\[999999\]`);
});

test("a class of the root layout is in it", () => {
  expect(css).toContain(".min-h-full{");
  expect(css).toContain(".antialiased{");
});

test("a class that only a builder file uses is in it", () => {
  expect(css).toContain(".bg-emerald-500");
});

test("the variable of a color that no core element uses is in it", () => {
  expect(css).toContain("--color-fuchsia-500");
});

test("the reset is in it", () => {
  expect(css).toContain("box-sizing:border-box");
});

test("a dark class follows the dark and light classes, and the OS as fallback", () => {
  expect(css).toContain(String.raw`dark\:bg-gray-900:is(.dark,.dark *)`);
  expect(css).toContain(String.raw`dark\:bg-gray-900:not(.light,.light *)`);
});

test("each site color variable has its default", () => {
  expect(css).toContain("--color-background:#fff");
  expect(css).toContain("--color-background-dark:#0a0a0a");
  expect(css).toContain("--color-card-dark:#171717");
  expect(css).toContain("--color-primary:#4f46e5");
  expect(css).toContain("--color-success:var(--color-green-600)");
  expect(css).toContain("--color-info-soft:var(--color-sky-50)");
});

test("the old background variable is gone", () => {
  expect(css).not.toContain("--background:");
});

test("the content has the default font and color, and a dark color for the dark classes", () => {
  expect(css).toMatch(/\.np-main-content\{[^}]*font-family:Arial, ?Helvetica, ?sans-serif/);
  expect(css).toMatch(/\.np-main-content\{[^}]*color:#171717/);
  expect(css).toMatch(/\.np-main-content:is\(\.dark,\.dark \*\)\{[^}]*color:#ededed/);
});

test("no typography variable is left", () => {
  expect(css).not.toContain("--np-h1-");
  expect(css).not.toContain("--np-body-");
});

test("a list shows its markers", () => {
  // The minifier writes the default marker, disc, as "outside".
  expect(css).toMatch(/ul\{[^}]*list-style:(disc|outside)\}/);
  expect(css).toMatch(/ol\{[^}]*list-style:decimal/);
});

test("rich text has no heading, link or blockquote rule, and the foreground variable is gone", () => {
  expect(css).not.toContain(".np-richtext h2");
  expect(css).not.toContain(".np-richtext a");
  expect(css).not.toContain(".np-richtext blockquote");
  expect(css).toContain(".np-richtext:empty:before");
  expect(css).not.toContain("--foreground");
});
