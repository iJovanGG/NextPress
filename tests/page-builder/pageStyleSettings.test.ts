import { expect, test, vi } from "vitest";
import type { CanvasNode } from "NextPress/documents/tree";

vi.mock("NextPress/media/storage", () => ({}));

const { pageStyleSettings } = await import("NextPress/page-builder/pageStylesheet");

const KEY = "core:container-0b5d6c0e-3f7a-4c41-9a51-2f8e1c7d9a10";
const CONTENT: CanvasNode[] = [
  { key: KEY, elementId: "core:container", props: {}, settings: {}, children: [] },
];

function saved(entries: Record<string, unknown>) {
  return pageStyleSettings({ viewports: { desktop: { [KEY]: entries } } }, CONTENT);
}

test("the default and dark parts of a value and a hover value are kept", () => {
  const entry = {
    value: { default: "#000000", dark: "#ffffff" },
    hoverValue: { default: "#111111", dark: "#eeeeee" },
  };
  expect(saved({ backgroundColor: entry }).viewports?.desktop[KEY]).toEqual({ backgroundColor: entry });
});

test("an entry with the old shape is dropped", () => {
  expect(saved({ backgroundColor: { value: "#000000" }, padding: { value: { top: 1 } } })).toEqual({
    viewports: {},
    nodes: {},
  });
});

test("dark is dropped for a field without supportsDarkmode", () => {
  expect(
    saved({ opacity: { value: { default: 1, dark: 0.5 }, hoverValue: { dark: 0.2 } } }).viewports?.desktop[KEY]
  ).toEqual({ opacity: { value: { default: 1 } } });
});
