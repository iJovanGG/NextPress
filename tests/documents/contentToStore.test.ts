import { expect, test } from "vitest";
import { contentToStore, REGION_ELEMENT_ID } from "NextPress/documents/regions";
import type { CanvasNode } from "NextPress/documents/tree";

function node(elementId: string, settings = {}): CanvasNode {
  return { key: `${elementId}-key`, elementId, props: {}, settings, children: [] };
}

const region = node(REGION_ELEMENT_ID, { name: "main" });
const stored = [node("core:text")];
const submitted: CanvasNode[] = [];

test("a layout with no region keeps the stored content", () => {
  expect(contentToStore([node("core:header")], stored, submitted)).toBe(stored);
});

test("a type with no layout keeps the stored content", () => {
  expect(contentToStore([], stored, submitted)).toBe(stored);
});

test("a layout with a region stores the submitted content", () => {
  expect(contentToStore([node("core:header"), region], stored, submitted)).toBe(submitted);
});
