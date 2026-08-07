// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import TabsElement from "NextPress/page-builder/elements/components/TabsElement";

afterEach(cleanup);

const ITEMS = ["One", "Two", "Three"].map((title) => ({
  title,
  content: [{ tag: "p", children: [`${title} body`] }],
}));

function setup(settings: Record<string, unknown> = {}) {
  render(<TabsElement settings={{ items: ITEMS, ...settings }} />);
  return screen.getAllByRole("tab");
}

function selected(): string[] {
  return screen.getAllByRole("tab").filter((tab) => tab.getAttribute("aria-selected") === "true").map((tab) => tab.textContent ?? "");
}

function shownPanel(): string {
  return screen.getByRole("tabpanel").textContent ?? "";
}

test("a click selects a tab and shows only its panel", () => {
  const tabs = setup();

  fireEvent.click(tabs[1]);

  expect(selected()).toEqual(["Two"]);
  expect(shownPanel()).toBe("Two body");
  expect(tabs[1].className).toContain("np-core-tabs__tab--active");
  expect(tabs[0].className).not.toContain("np-core-tabs__tab--active");
});

test("only the selected tab is in the tab order", () => {
  const tabs = setup();

  expect(tabs.map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);
});

test("the arrow keys move to the next and previous tab and wrap around", () => {
  const tabs = setup();

  fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
  expect(selected()).toEqual(["Two"]);
  expect(document.activeElement).toBe(tabs[1]);

  fireEvent.keyDown(tabs[1], { key: "ArrowLeft" });
  fireEvent.keyDown(tabs[0], { key: "ArrowLeft" });
  expect(selected()).toEqual(["Three"]);

  fireEvent.keyDown(tabs[2], { key: "ArrowRight" });
  expect(selected()).toEqual(["One"]);
});

test("Home and End select the first and the last tab", () => {
  const tabs = setup();

  fireEvent.keyDown(tabs[0], { key: "End" });
  expect(selected()).toEqual(["Three"]);
  expect(shownPanel()).toBe("Three body");

  fireEvent.keyDown(tabs[2], { key: "Home" });
  expect(selected()).toEqual(["One"]);
});

test("vertical tabs use the up and down arrows", () => {
  const tabs = setup({ orientation: "vertical" });

  fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
  expect(selected()).toEqual(["One"]);

  fireEvent.keyDown(tabs[0], { key: "ArrowDown" });
  expect(selected()).toEqual(["Two"]);

  fireEvent.keyDown(tabs[1], { key: "ArrowUp" });
  expect(selected()).toEqual(["One"]);
});

test("defaultTab starts on that tab", () => {
  setup({ defaultTab: 3 });

  expect(selected()).toEqual(["Three"]);
});

test("a changed defaultTab selects that tab again", () => {
  const { rerender } = render(<TabsElement settings={{ items: ITEMS }} />);

  fireEvent.click(screen.getAllByRole("tab")[1]);
  rerender(<TabsElement settings={{ items: ITEMS, defaultTab: 3 }} />);

  expect(selected()).toEqual(["Three"]);
});
