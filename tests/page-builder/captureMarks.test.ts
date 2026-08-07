// @vitest-environment jsdom

import { expect, test } from "vitest";
import { outline } from "NextPress/page-builder/assistant/capture";
import { newNode } from "NextPress/documents/tree";
import { nodeClass } from "NextPress/page-builder/element-settings/pageCss";

function boxOfNode(key: string) {
  const box = document.createElement("div");
  box.className = `np-core-container ${nodeClass(key)}`;
  return box;
}

test("outlines the copy of a marked node inside its box, in the color of the mark", () => {
  const marked = newNode("core:container");
  const copy = boxOfNode(marked.key);

  outline(copy, [{ key: marked.key, color: "#e11d48" }]);

  expect(copy.style.outline).toBe("4px solid #e11d48");
  expect(copy.style.outlineOffset).toBe("-4px");
});

test("leaves a node that is not marked as it is", () => {
  const marked = newNode("core:container");
  const other = newNode("core:container");
  const copy = boxOfNode(other.key);

  outline(copy, [{ key: marked.key, color: "#e11d48" }]);

  expect(copy.style.outline).toBe("");
});

test("gives each mark its own color", () => {
  const first = newNode("core:container");
  const second = newNode("core:container");
  const marks = [
    { key: first.key, color: "#e11d48" },
    { key: second.key, color: "#2563eb" },
  ];
  const a = boxOfNode(first.key);
  const b = boxOfNode(second.key);

  outline(a, marks);
  outline(b, marks);

  expect([a.style.outline, b.style.outline]).toEqual(["4px solid #e11d48", "4px solid #2563eb"]);
});

test("ignores text nodes and elements that are not HTML", () => {
  const marked = newNode("core:container");

  expect(() => outline(document.createTextNode("x"), [{ key: marked.key, color: "#000" }])).not.toThrow();
  expect(() => outline(document.createElementNS("http://www.w3.org/2000/svg", "svg"), [{ key: marked.key, color: "#000" }])).not.toThrow();
});
