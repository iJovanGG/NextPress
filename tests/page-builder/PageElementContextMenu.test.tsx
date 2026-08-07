// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import PageElementContextMenu from "NextPress/page-builder/components/PageElementContextMenu";
import {
  containerId,
  elementMenuItems,
  pasteMenuItems,
  type ElementMenuSource,
  type MenuItem,
} from "NextPress/page-builder/components/pageElementMenu";
import type { CanvasNode } from "NextPress/documents/tree";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const item = (label: string, extra: Partial<MenuItem> = {}): MenuItem => ({ label, run: vi.fn(), ...extra });
const removeItem = () => [item("Delete")];

function source(overrides: Partial<ElementMenuSource> = {}): ElementMenuSource {
  return {
    canDuplicate: () => true,
    isMissing: () => false,
    placementError: () => undefined,
    pasteCheck: () => ({ copied: false }),
    canPasteStyle: () => false,
    onCopy: vi.fn(),
    onPaste: vi.fn(),
    onCopyStyle: vi.fn(),
    onPasteStyle: vi.fn(),
    onAddContainer: vi.fn(),
    onDuplicate: vi.fn(),
    onFilter: vi.fn(),
    onRemove: vi.fn(),
    ...overrides,
  };
}

const node = (elementId: string): CanvasNode => ({ key: "n", elementId, props: {}, settings: {}, children: [] });
const labels = (items: MenuItem[]) => items.map((entry) => entry.label);

test("the items come in the shared order", () => {
  const items = elementMenuItems(node(containerId), source({ pasteCheck: () => ({ copied: true }), canPasteStyle: () => true }));

  expect(labels(items)).toEqual([
    "Copy",
    "Paste",
    "Copy style",
    "Paste style",
    "Add container",
    "Duplicate",
    "Filter",
    "Delete",
  ]);
});

test("Paste, Paste style, and Add container are hidden when they do not apply", () => {
  const items = elementMenuItems(node("core.heading"), source());

  expect(labels(items)).toEqual(["Copy", "Copy style", "Duplicate", "Filter", "Delete"]);
});

test("Add container is hidden when the container takes no container", () => {
  const items = elementMenuItems(node(containerId), source({ placementError: () => "Container is full." }));

  expect(labels(items)).not.toContain("Add container");
});

test("Copy and Duplicate are disabled with a reason, not hidden, when the role cannot duplicate", () => {
  const items = elementMenuItems(node(containerId), source({ canDuplicate: () => false }));

  const [copy, duplicate] = ["Copy", "Duplicate"].map((label) => items.find((entry) => entry.label === label));

  expect(copy?.disabledReason).toBeDefined();
  expect(duplicate?.disabledReason).toBe(copy?.disabledReason);
});

test("every copy and paste item is disabled with the missing reason on a missing element, the rest still works", () => {
  const items = elementMenuItems(
    node("gone:widget"),
    source({ canDuplicate: () => false, isMissing: () => true, canPasteStyle: () => true })
  );
  const reasonOf = (label: string) => items.find((entry) => entry.label === label)?.disabledReason;

  for (const label of ["Copy", "Copy style", "Paste style", "Duplicate"]) {
    expect(reasonOf(label)).toBe("Missing from the registry");
  }
  expect(reasonOf("Filter")).toBeUndefined();
  expect(reasonOf("Delete")).toBeUndefined();
});

test("a menu item calls its callback with the key of the node", () => {
  const menu = source({ pasteCheck: () => ({ copied: true }) });

  elementMenuItems(node(containerId), menu).find((entry) => entry.label === "Paste")?.run();

  expect(menu.onPaste).toHaveBeenCalledWith("n");
});

test("a paste-only menu has Paste only, and nothing without a copy", () => {
  expect(labels(pasteMenuItems("n", source({ pasteCheck: () => ({ copied: true }) })))).toEqual(["Paste"]);
  expect(pasteMenuItems("n", source())).toEqual([]);
});

test("the paste-only menu of the page root pastes with a null key", () => {
  const menu = source({ pasteCheck: () => ({ copied: true }) });

  pasteMenuItems(null, menu)[0]?.run();

  expect(menu.onPaste).toHaveBeenCalledWith(null);
});

test("the menu lists its items and runs one, then closes", () => {
  const duplicate = item("Duplicate");
  const onClose = vi.fn();
  render(<PageElementContextMenu at={{ x: 10, y: 20 }} items={[duplicate]} onClose={onClose} />);

  fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));

  expect(duplicate.run).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("a disabled item shows its reason as the tooltip and does not run", () => {
  const paste = item("Paste", { disabledReason: "Row takes no Section." });
  render(<PageElementContextMenu at={{ x: 0, y: 0 }} items={[paste]} onClose={() => {}} />);

  const button = screen.getByRole("menuitem", { name: "Paste" }) as HTMLButtonElement;
  fireEvent.click(button);

  expect(button.disabled).toBe(true);
  expect(button.title).toBe("Row takes no Section.");
  expect(paste.run).not.toHaveBeenCalled();
});

test("the menu closes on Escape, on a press outside it, and on a scroll", () => {
  const onClose = vi.fn();
  render(
    <>
      <p>outside</p>
      <PageElementContextMenu at={{ x: 0, y: 0 }} items={removeItem()} onClose={onClose} />
    </>
  );

  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.mouseDown(screen.getByText("outside"));
  fireEvent.scroll(document);

  expect(onClose).toHaveBeenCalledTimes(3);
});

test("a press inside the menu does not close it", () => {
  const onClose = vi.fn();
  render(<PageElementContextMenu at={{ x: 0, y: 0 }} items={removeItem()} onClose={onClose} />);

  fireEvent.mouseDown(screen.getByRole("menu"));

  expect(onClose).not.toHaveBeenCalled();
});

test("the menu stays inside the window", () => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    left: 0, top: 0, width: 200, height: 100, x: 0, y: 0, right: 200, bottom: 100, toJSON: () => ({}),
  });
  render(<PageElementContextMenu at={{ x: window.innerWidth - 5, y: window.innerHeight - 5 }} items={removeItem()} onClose={() => {}} />);

  const menu = screen.getByRole("menu");

  expect(Number.parseInt(menu.style.left)).toBe(window.innerWidth - 200 - 4);
  expect(Number.parseInt(menu.style.top)).toBe(window.innerHeight - 100 - 4);
});
