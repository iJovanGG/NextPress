// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import BuilderDragContext from "NextPress/page-builder/canvas/BuilderDragContext";
import BuilderPanel from "NextPress/page-builder/components/BuilderPanel";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";

function element(label: string, category?: string): SerializedPageElement {
  return {
    id: `test:${label.toLowerCase()}`,
    label,
    ...(category ? { category } : {}),
    elementType: "element",
    hasChildren: false,
    childrenType: "*",
    settings: [],
    styleSettings: [],
  };
}

const ELEMENTS = [
  element("Text", "Basic"),
  element("Container", "Structural"),
  element("Login Form", "Authentication"),
  element("Button", "Basic"),
  element("Mystery"),
  element("Header", "Theme Parts"),
];

afterEach(cleanup);

function renderPanel(elements = ELEMENTS) {
  render(
    <BuilderDragContext elementById={() => undefined}>
      <BuilderPanel elements={elements} onCollapse={() => {}} />
    </BuilderDragContext>
  );
}

function categoryTitles() {
  return screen.getAllByRole("button", { expanded: true }).map((button) => button.textContent);
}

test("groups the elements by category, A to Z, with Uncategorized last", () => {
  renderPanel();

  expect(categoryTitles()).toEqual(["Authentication", "Basic", "Structural", "Theme Parts", "Uncategorized"]);
});

test("keeps the registry order of the elements inside a category", () => {
  renderPanel();

  const basic = screen.getByRole("group", { name: "Basic" });

  expect(basic.textContent).toBe("TextButton");
});

test("shows every category open, and a click on the title closes and opens it", () => {
  renderPanel();

  fireEvent.click(screen.getByRole("button", { name: "Basic" }));
  expect(screen.queryByText("Text")).toBeNull();
  expect(screen.getByRole("button", { name: "Basic" }).getAttribute("aria-expanded")).toBe("false");

  fireEvent.click(screen.getByRole("button", { name: "Basic" }));
  expect(screen.getByText("Text")).toBeTruthy();
});

function search(text: string) {
  fireEvent.change(screen.getByRole("searchbox", { name: "Search elements" }), { target: { value: text } });
}

test("search keeps the elements whose name has the text, whatever the case", () => {
  renderPanel();

  search("bU");

  expect(screen.getByText("Button")).toBeTruthy();
  expect(screen.queryByText("Text")).toBeNull();
  expect(screen.queryByText("Container")).toBeNull();
});

test("search hides a category with no match", () => {
  renderPanel();

  search("button");

  expect(categoryTitles()).toEqual(["Basic"]);
});

test("search shows a closed category that has a match, and the closed state returns when the search is cleared", () => {
  renderPanel();
  fireEvent.click(screen.getByRole("button", { name: "Basic" }));

  search("button");
  expect(screen.getByText("Button")).toBeTruthy();

  search("");
  expect(screen.queryByText("Button")).toBeNull();
  expect(categoryTitles()).toContain("Structural");
});

test("search with no match shows a message", () => {
  renderPanel();

  search("zzz");

  expect(screen.getByText("No elements found")).toBeTruthy();
});
