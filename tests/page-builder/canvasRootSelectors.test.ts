import { expect, test } from "vitest";
import { canvasStylesheetCss } from "NextPress/page-builder/builder-stylesheets/canvasStylesheetTransform";

const convert = (css: string) => canvasStylesheetCss(css, { name: "n", url: "/a.css", file: "a.css" });

test("a :root inside :where() or :is() becomes the canvas, as a leading one does", () => {
  expect(convert(":root { --a: 1; }")).toContain(":scope {");
  expect(convert(":where(:root) { --a: 1; }")).toContain(":where(:scope) {");
  expect(convert(":is(:root, .x) .y { --a: 1; }")).toContain(":is(:scope, .x) .y {");
  expect(convert(":where(.card) { --a: 1; }")).toContain(":where(.card) {");
});
