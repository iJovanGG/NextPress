import { beforeEach, expect, test } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { CanvasNode } from "NextPress/documents/tree";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { testAddon } from "../helpers/testAddon";

const pageTypes = nextpressRegistries.pageTypes;

beforeEach(() => {
  for (const entry of pageTypes.templates()) pageTypes.unregisterAddon(entry.owner);
});

function entries(): string[] {
  return pageTypes.templates().map((entry) => `${entry.pageType}:${entry.type}`).sort();
}

test("a type that declares a page template gets a page entry beside its layout", () => {
  nextpressRegistries.pageTypes.register(testAddon("blog", {
    pageTypes: [{ name: "blogPost", pageTemplate: {} }, { name: "event" }],
  }));

  expect(entries()).toEqual(["blogPost:layout", "blogPost:page", "event:layout"]);
});

test("the declared page template default is read into the entry", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "np-page-entry-"));
  const entry = { padding: { value: { default: { top: 10 } } } };
  const styles = { viewports: { desktop: { "intro-key": entry } } };
  writeFileSync(path.join(dir, "start.json"), JSON.stringify({ main: [{ key: "intro-key", elementId: "intro", props: {}, settings: {}, children: [] }] }));
  writeFileSync(path.join(dir, "start-styles.json"), JSON.stringify(styles));

  nextpressRegistries.pageTypes.register(testAddon("blog", {
    pageTypes: [{ name: "blogPost", pageTemplate: { content: "start.json", styles: "start-styles.json" } }],
  }, { dir }));
  rmSync(dir, { recursive: true, force: true });

  const declaration = pageTypes.pageTemplate("blogPost");
  const main = (declaration?.loadedDefault?.content as Record<string, CanvasNode[]>).main;
  expect(declaration?.source).toBe("blog");
  expect(main.map((node) => node.elementId)).toEqual(["blog:intro"]);
  expect(declaration?.loadedDefault?.styleSettings).toEqual({ viewports: { desktop: { [main[0].key]: entry } } });
});

test("unregistering an addon removes its page entries", () => {
  nextpressRegistries.pageTypes.register(testAddon("blog", {
    pageTypes: [{ name: "blogPost", pageTemplate: {} }],
  }));

  nextpressRegistries.pageTypes.unregisterAddon("plugin:blog");

  expect(entries()).toEqual([]);
});
