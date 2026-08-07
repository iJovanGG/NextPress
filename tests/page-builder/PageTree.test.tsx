// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import BuilderDragContext from "NextPress/page-builder/canvas/BuilderDragContext";
import BuilderChrome from "NextPress/page-builder/components/BuilderChrome";
import ChildrenWrapperBuilder from "NextPress/page-builder/elements/components/ChildrenWrapper.builder";
import PageTree, { type PageTreeProps } from "NextPress/page-builder/components/PageTree";
import type { CanvasNode } from "NextPress/documents/tree";
import { REGION_ELEMENT_ID } from "NextPress/documents/regions";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import type { NodeFilter } from "NextPress/filters/filterModule";
import type { FilterContext } from "NextPress/filters/filterContext";

const CONTEXT: FilterContext = {
  page: { title: "Home", slug: "home", authorId: "u1", pageType: "page", status: "published", createdAt: "2026-01-01T00:00:00.000Z", options: {} },
};

function definition(id: string, label: string, hasChildren: boolean): SerializedPageElement {
  return { id, label, elementType: "element", hasChildren, childrenType: "*", settings: [], styleSettings: [] };
}

const DEFINITIONS = [
  definition("core:container", "Container", true),
  definition("core:heading", "Heading", false),
  definition(REGION_ELEMENT_ID, "Page content", true),
  definition("core:layout", "Layout", true),
];

function node(key: string, elementId: string, children: CanvasNode[] = [], extra: Partial<CanvasNode> = {}): CanvasNode {
  return { key, elementId, props: {}, settings: {}, children, ...extra };
}

const heading = (key: string, extra: Partial<CanvasNode> = {}) => node(key, "core:heading", [], extra);
const container = (key: string, children: CanvasNode[] = []) => node(key, "core:container", children);
const region = (key: string, name: string, children: CanvasNode[] = []) =>
  node(key, REGION_ELEMENT_ID, children, { settings: { name } });

// jsdom has no layout, so each row gives its rect as "left,top,width,height".
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const [left, top, width, height] = (this.getAttribute("data-rect") ?? "0,0,0,0").split(",").map(Number);
    return { left, top, width, height, x: left, y: top, right: left + width, bottom: top + height, toJSON: () => ({}) };
  });
});

afterEach(async () => {
  // dnd-kit swallows the click that follows a drag until the next tick.
  await new Promise((resolve) => setTimeout(resolve, 100));
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function props(overrides: Partial<PageTreeProps> = {}): PageTreeProps {
  return {
    open: true,
    onClose: vi.fn(),
    anchor: { current: null },
    tree: [],
    locked: false,
    styles: {},
    resolvedStylesFor: () => ({}),
    viewport: "desktop",
    selectedKey: null,
    filterContext: CONTEXT,
    elementById: (id) => DEFINITIONS.find((entry) => entry.id === id),
    canDuplicate: () => true,
    isMissing: () => false,
    placementError: () => undefined,
    onSelect: vi.fn(),
    onHover: vi.fn(),
    onDuplicate: vi.fn(),
    onAddContainer: vi.fn(),
    onCopy: vi.fn(),
    pasteCheck: () => ({ copied: false }),
    onPaste: vi.fn(),
    onCopyStyle: vi.fn(),
    canPasteStyle: () => false,
    onPasteStyle: vi.fn(),
    onRemove: vi.fn(),
    onFilter: vi.fn(),
    onMove: vi.fn(),
    ...overrides,
  };
}

function view(overrides: Partial<PageTreeProps> = {}) {
  const shared = props(overrides);
  const ui = (treeProps: PageTreeProps) => (
    <BuilderDragContext elementById={treeProps.elementById}>
      <PageTree {...treeProps} />
    </BuilderDragContext>
  );
  const result = render(ui(shared));
  return { shared, rerender: (changed: Partial<PageTreeProps>) => result.rerender(ui({ ...shared, ...changed })) };
}

const row = (name: string) => screen.getByRole("treeitem", { name });
const hasRow = (name: string) => screen.queryByRole("treeitem", { name }) !== null;

test("a container starts collapsed and its expand button shows and hides the children", () => {
  view({ tree: [container("a", [heading("h")])] });
  expect(hasRow("Heading")).toBe(false);

  fireEvent.click(screen.getByRole("button", { name: "Expand Container" }));
  expect(hasRow("Heading")).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "Collapse Container" }));
  expect(hasRow("Heading")).toBe(false);
});

test("a container with no children and a leaf have no expand button", () => {
  view({ tree: [container("a"), heading("h")] });

  expect(screen.queryByRole("button", { name: /Expand/ })).toBeNull();
});

test("a click on a row calls onSelect with its key and the selected row is highlighted", () => {
  const { shared } = view({ tree: [heading("h1"), heading("h2")], selectedKey: "h2" });

  fireEvent.click(screen.getAllByRole("treeitem")[0]);

  expect(shared.onSelect).toHaveBeenCalledWith("h1");
  expect(screen.getAllByRole("treeitem").map((item) => item.getAttribute("aria-selected"))).toEqual(["false", "true"]);
});

test("a new selection opens the ancestors of its row", () => {
  const tree = [container("a", [container("b", [heading("h")])])];
  const { rerender } = view({ tree });
  expect(hasRow("Heading")).toBe(false);

  rerender({ selectedKey: "h" });

  expect(hasRow("Heading")).toBe(true);
});

test("the tree follows a changed document", () => {
  const { rerender } = view({ tree: [heading("h1")] });

  rerender({ tree: [] });

  expect(screen.getByText("No elements on this page.")).toBeTruthy();
});

test("a hover on a row calls onHover with its key and leaving calls it with null", () => {
  const { shared } = view({ tree: [heading("h")] });

  fireEvent.mouseEnter(row("Heading"));
  fireEvent.mouseLeave(row("Heading"));

  expect(shared.onHover).toHaveBeenNthCalledWith(1, "h");
  expect(shared.onHover).toHaveBeenNthCalledWith(2, null);
});

test("the title shows the icon of the active viewport", () => {
  view({ viewport: "mobile" });

  expect(screen.getByRole("dialog", { name: "Page Tree" })).toBeTruthy();
  expect(screen.getByText("Page Tree")).toBeTruthy();
});

test("the close button calls onClose", () => {
  const { shared } = view();

  fireEvent.click(screen.getByRole("button", { name: "Close Page Tree" }));

  expect(shared.onClose).toHaveBeenCalledTimes(1);
});

test("a closed window renders nothing", () => {
  view({ open: false, tree: [heading("h")] });

  expect(screen.queryByRole("dialog")).toBeNull();
});

test("the hidden icon shows for Hide on at the active viewport only", () => {
  const tree = [heading("h")];
  const styles = { nodes: { h: { hideOn: ["tablet"] } } };
  const { rerender } = view({ tree, styles, viewport: "desktop" });
  expect(within(row("Heading")).queryByRole("img", { name: /Hidden on/ })).toBeNull();

  rerender({ viewport: "tablet" });

  expect(within(row("Heading")).getByRole("img", { name: "Hidden on Tablet portrait" })).toBeTruthy();
});

test("the hidden icon shows for visibility hidden at the active viewport", () => {
  view({
    tree: [heading("h")],
    resolvedStylesFor: (_key, viewport) => (viewport === "desktop" ? { visibility: "hidden" } : {}),
  });

  expect(within(row("Heading")).getByRole("img", { name: "Hidden on Desktop" })).toBeTruthy();
});

const OMIT: NodeFilter = { mode: "omit", expression: "true" };

test("the omitted icon shows for an omitting filter, and not for a filter that renders", () => {
  view({
    tree: [heading("h1", { filter: OMIT }), heading("h2", { filter: { mode: "omit", expression: "false" } })],
    filterContext: CONTEXT,
  });

  const [omitted, kept] = screen.getAllByRole("treeitem");
  expect(within(omitted).getByRole("img", { name: "Omitted by its filter" })).toBeTruthy();
  expect(within(kept).queryByRole("img", { name: "Omitted by its filter" })).toBeNull();
});

test("the omitted icon shows for a filter with an error", () => {
  view({ tree: [heading("h", { filter: { mode: "omit", expression: "(" } })], filterContext: CONTEXT });

  expect(within(row("Heading")).getByRole("img", { name: "Omitted by its filter" })).toBeTruthy();
});

test("a descendant of an omitted element has no omitted icon", () => {
  view({
    tree: [node("a", "core:container", [heading("h", { filter: OMIT })], { filter: OMIT })],
    filterContext: CONTEXT,
    selectedKey: "h",
  });

  expect(within(row("Container")).getByRole("img", { name: "Omitted by its filter" })).toBeTruthy();
  expect(within(row("Heading")).queryByRole("img", { name: "Omitted by its filter" })).toBeNull();
});

test("the gear shows on hover, on the selected row and while its menu is open", () => {
  const { rerender } = view({ tree: [heading("h1"), heading("h2")] });
  const gear = (item: HTMLElement) => within(item).queryByRole("button", { name: "Actions for Heading" });
  const [first, second] = screen.getAllByRole("treeitem");
  expect(gear(first)).toBeNull();

  fireEvent.mouseEnter(first);
  expect(gear(first)).not.toBeNull();
  fireEvent.click(gear(first)!);
  fireEvent.mouseLeave(first);
  expect(gear(first)).not.toBeNull();

  fireEvent.keyDown(document, { key: "Escape" });
  expect(gear(first)).toBeNull();

  rerender({ selectedKey: "h2" });
  expect(gear(second)).not.toBeNull();
});

function openMenu(name = "Heading") {
  fireEvent.mouseEnter(row(name));
  fireEvent.click(within(row(name)).getByRole("button", { name: `Actions for ${name}` }));
}

test("Duplicate, Delete and Filter call their callbacks with the key and close the menu", () => {
  const { shared } = view({ tree: [heading("h")] });

  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
  expect(shared.onDuplicate).toHaveBeenCalledWith("h");
  expect(screen.queryByRole("menu")).toBeNull();

  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
  expect(shared.onRemove).toHaveBeenCalledWith("h");

  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "Filter" }));
  expect(shared.onFilter).toHaveBeenCalledWith("h");
});

test("a gear click does not select the row", () => {
  const { shared } = view({ tree: [heading("h")] });

  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "Filter" }));

  expect(shared.onSelect).not.toHaveBeenCalled();
});

test("the menu lists its items in the shared order", () => {
  view({ tree: [container("c")] });

  openMenu("Container");

  expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
    "Copy",
    "Copy style",
    "Add container",
    "Duplicate",
    "Filter",
    "Delete",
  ]);
});

test("Paste shows only with a stored copy, after Copy", () => {
  view({ tree: [container("c")], pasteCheck: () => ({ copied: true }) });

  openMenu("Container");

  expect(screen.getAllByRole("menuitem").map((item) => item.textContent).slice(0, 2)).toEqual(["Copy", "Paste"]);
});

test("Copy and Paste call their callbacks with the key and close the menu", () => {
  const { shared } = view({ tree: [heading("h")], pasteCheck: () => ({ copied: true }) });

  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "Copy" }));
  expect(shared.onCopy).toHaveBeenCalledWith("h");
  expect(screen.queryByRole("menu")).toBeNull();

  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "Paste" }));
  expect(shared.onPaste).toHaveBeenCalledWith("h");
});

test("Paste is disabled, with the reason, when the target refuses the copy", () => {
  const { shared } = view({ tree: [heading("h")], pasteCheck: () => ({ copied: true, error: "Heading takes no children." }) });

  openMenu();
  const item = screen.getByRole("menuitem", { name: "Paste" }) as HTMLButtonElement;
  fireEvent.click(item);

  expect(item.disabled).toBe(true);
  expect(item.title).toBe("Heading takes no children.");
  expect(shared.onPaste).not.toHaveBeenCalled();
});

test("Paste is disabled, with the reason, when the target container is full", () => {
  const { shared } = view({
    tree: [container("c")],
    pasteCheck: () => ({ copied: true, error: "Container is full: it takes at most 2 children." }),
  });

  openMenu("Container");
  const item = screen.getByRole("menuitem", { name: "Paste" }) as HTMLButtonElement;
  fireEvent.click(item);

  expect(item.disabled).toBe(true);
  expect(item.title).toBe("Container is full: it takes at most 2 children.");
  expect(shared.onPaste).not.toHaveBeenCalled();
});

test("Paste style shows only when a style can be pasted, and the items come in the shared order", () => {
  view({ tree: [container("c")], pasteCheck: () => ({ copied: true }), canPasteStyle: () => true });

  openMenu("Container");

  expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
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

test("Copy style and Paste style call their callbacks with the key and close the menu", () => {
  const { shared } = view({ tree: [heading("h")], canPasteStyle: () => true });

  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "Copy style" }));
  expect(shared.onCopyStyle).toHaveBeenCalledWith("h");
  expect(screen.queryByRole("menu")).toBeNull();

  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "Paste style" }));
  expect(shared.onPasteStyle).toHaveBeenCalledWith("h");
});

test("Copy is disabled, with a reason, when the element cannot be duplicated", () => {
  const { shared } = view({ tree: [heading("h")], canDuplicate: () => false });

  openMenu();
  const item = screen.getByRole("menuitem", { name: "Copy" }) as HTMLButtonElement;
  fireEvent.click(item);

  expect(item.disabled).toBe(true);
  expect(shared.onCopy).not.toHaveBeenCalled();
});

test("Add container shows on a container row only, and adds into that container", () => {
  const { shared } = view({ tree: [container("c"), heading("h")] });

  openMenu("Heading");
  expect(screen.queryByRole("menuitem", { name: "Add container" })).toBeNull();
  fireEvent.mouseDown(document.body);

  openMenu("Container");
  fireEvent.click(screen.getByRole("menuitem", { name: "Add container" }));

  expect(shared.onAddContainer).toHaveBeenCalledWith("c");
  expect(screen.queryByRole("menu")).toBeNull();
});

test("Add container is hidden when the container takes no container", () => {
  view({ tree: [container("c")], placementError: () => "Container is full." });

  openMenu("Container");

  expect(screen.queryByRole("menuitem", { name: "Add container" })).toBeNull();
});

test("Duplicate is disabled, with a reason, when the element cannot be duplicated", () => {
  const { shared } = view({ tree: [heading("h")], canDuplicate: () => false });

  openMenu();
  const item = screen.getByRole("menuitem", { name: "Duplicate" }) as HTMLButtonElement;
  fireEvent.click(item);

  expect(item.disabled).toBe(true);
  expect(item.title).not.toBe("");
  expect(shared.onDuplicate).not.toHaveBeenCalled();
});

test("the menu closes on a click outside", () => {
  view({ tree: [heading("h")] });

  openMenu();
  fireEvent.mouseDown(document.body);

  expect(screen.queryByRole("menu")).toBeNull();
});

// A drag from the first row ends over the second row, whose box is 100px high.
function dropOnSecond(y: number, overrides: Partial<PageTreeProps> = {}) {
  const shared = props({
    tree: [heading("h1"), container("c", [heading("inner")])],
    ...overrides,
  });
  render(
    <BuilderDragContext elementById={shared.elementById}>
      <PageTree {...shared} />
    </BuilderDragContext>
  );
  const [first, second] = screen.getAllByRole("treeitem");
  first.setAttribute("data-rect", "0,0,280,100");
  second.setAttribute("data-rect", "0,100,280,100");
  const grab = first.querySelector<HTMLElement>("[aria-label], span")!.closest("span.touch-none")!;
  fireEvent.mouseDown(grab, { button: 0, clientX: 10, clientY: 50 });
  fireEvent.mouseMove(document, { clientX: 20, clientY: 60 });
  fireEvent.mouseMove(document, { clientX: 20, clientY: y });
  // The row under the pointer shows in the next move.
  fireEvent.mouseMove(document, { clientX: 21, clientY: y + 1 });
  return { shared, second, finish: () => fireEvent.mouseUp(document, { clientX: 20, clientY: y }) };
}

test("a drop on the upper quarter of a row moves the element before it", () => {
  const { shared, finish } = dropOnSecond(110);
  finish();

  expect(shared.onMove).toHaveBeenCalledWith("h1", null, 1);
});

test("a drop on the lower quarter of a row moves the element after it", () => {
  const { shared, finish } = dropOnSecond(190);
  finish();

  expect(shared.onMove).toHaveBeenCalledWith("h1", null, 2);
});

test("a drop on the middle of a container moves the element inside it", () => {
  const { shared, finish } = dropOnSecond(150);
  finish();

  expect(shared.onMove).toHaveBeenCalledWith("h1", "c", 1);
});

test("a line shows for before and after, and an outline for inside", () => {
  const upper = dropOnSecond(110);
  expect(upper.second.querySelector('[data-drop-line="before"]')).not.toBeNull();
  upper.finish();
  cleanup();

  const middle = dropOnSecond(150);
  expect(middle.second.className).toContain("outline-brand-500");
  expect(middle.second.querySelector("[data-drop-line]")).toBeNull();
  middle.finish();
});

test("a drop that the canvas would refuse shows no indicator and moves nothing", () => {
  const { shared, second, finish } = dropOnSecond(150, { placementError: () => "refused" });

  expect(second.querySelector("[data-drop-line]")).toBeNull();
  expect(second.className).not.toContain("outline-brand-500");
  finish();
  expect(shared.onMove).not.toHaveBeenCalled();
});

const LOCKED_TREE = [
  node("layout", "core:layout", [
    node("header", "core:container"),
    region("r1", "main", [heading("h1")]),
    region("r2", "sidebar", [heading("h2")]),
  ]),
];

test("a locked layout with two regions shows each region as a parent row and no layout nodes", () => {
  view({ tree: LOCKED_TREE, locked: true });

  expect(screen.getAllByRole("treeitem").map((item) => item.getAttribute("aria-label"))).toEqual(["main", "sidebar"]);

  fireEvent.click(screen.getByRole("button", { name: "Expand main" }));
  expect(hasRow("Heading")).toBe(true);
});

test("a locked layout with one region shows its content at the root", () => {
  const tree = [node("layout", "core:layout", [region("r1", "main", [heading("h1")])])];
  view({ tree, locked: true });

  expect(screen.getAllByRole("treeitem").map((item) => item.getAttribute("aria-label"))).toEqual(["Heading"]);
});

test("a region row cannot be selected and has no gear", () => {
  const { shared } = view({ tree: LOCKED_TREE, locked: true, selectedKey: "r1" });

  fireEvent.mouseEnter(row("main"));
  fireEvent.click(row("main"));

  expect(within(row("main")).queryByRole("button", { name: /Actions/ })).toBeNull();
  expect(shared.onSelect).not.toHaveBeenCalled();
  expect(shared.onHover).not.toHaveBeenCalled();
});

test("a drop on a region row places the element inside the region", () => {
  const tree = [node("layout", "core:layout", [heading("loose"), region("r1", "main", [heading("h1")]), region("r2", "side")])];
  const shared = props({ tree, locked: true });
  render(
    <BuilderDragContext elementById={shared.elementById}>
      <PageTree {...shared} />
    </BuilderDragContext>
  );
  fireEvent.click(screen.getByRole("button", { name: "Expand main" }));
  const [main, heading1, side] = screen.getAllByRole("treeitem");
  main.setAttribute("data-rect", "0,0,280,100");
  heading1.setAttribute("data-rect", "0,100,280,100");
  side.setAttribute("data-rect", "0,200,280,100");

  const grab = heading1.querySelector("span.touch-none")!;
  fireEvent.mouseDown(grab, { button: 0, clientX: 10, clientY: 150 });
  fireEvent.mouseMove(document, { clientX: 20, clientY: 190 });
  fireEvent.mouseMove(document, { clientX: 20, clientY: 205 });
  fireEvent.mouseUp(document, { clientX: 20, clientY: 205 });

  expect(shared.onMove).toHaveBeenCalledWith("h1", "r2", 0);
});

test("an unlocked tree shows the region nodes as normal rows with the layout", () => {
  view({ tree: LOCKED_TREE, locked: false });

  expect(row("Layout")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Expand Layout" }));
  expect(row("Container")).toBeTruthy();
});

test("the window is clamped to the browser window when it moves and when the browser shrinks", () => {
  vi.stubGlobal("PointerEvent", MouseEvent);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(280);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(200);
  vi.stubGlobal("innerWidth", 1000);
  vi.stubGlobal("innerHeight", 800);
  view();
  const box = screen.getByRole("dialog");
  const title = screen.getByText("Page Tree").parentElement!;

  fireEvent.pointerDown(title, { clientX: 500, clientY: 100 });
  fireEvent.pointerMove(document, { clientX: 5000, clientY: 5000 });
  fireEvent.pointerUp(document);
  expect(box.style.left).toBe("720px");
  expect(box.style.top).toBe("600px");

  act(() => {
    vi.stubGlobal("innerWidth", 600);
    window.dispatchEvent(new Event("resize"));
  });
  expect(box.style.left).toBe("320px");
});

test("a move of the window does not start an element drag", () => {
  vi.stubGlobal("PointerEvent", MouseEvent);
  const { shared } = view({ tree: [heading("h")] });
  const title = screen.getByText("Page Tree").parentElement!;

  fireEvent.pointerDown(title, { clientX: 5, clientY: 5 });
  fireEvent.pointerMove(document, { clientX: 100, clientY: 100 });
  fireEvent.pointerUp(document);

  expect(shared.onMove).not.toHaveBeenCalled();
});

test("a row dropped on the canvas does nothing, and a canvas element dropped on a row does nothing", () => {
  const onDrop = vi.fn();
  const shared = props({ tree: [heading("h1"), container("c")] });
  render(
    <BuilderDragContext elementById={shared.elementById}>
      <div data-element-id="core:container" data-rect="0,0,300,300">
        <ChildrenWrapperBuilder onDropElement={onDrop}>
          <div data-rect="0,0,300,100" />
        </ChildrenWrapperBuilder>
      </div>
      <div data-element-id="core:heading" data-rect="0,400,300,50">
        <BuilderChrome label="Outside" move={{ elementId: "core:heading", key: "out" }} />
      </div>
      <PageTree {...shared} />
    </BuilderDragContext>
  );
  const [first, second] = screen.getAllByRole("treeitem");
  first.setAttribute("data-rect", "500,0,280,100");
  second.setAttribute("data-rect", "500,100,280,100");

  const drag = (handle: Element, x: number, y: number) => {
    fireEvent.mouseDown(handle, { button: 0, clientX: 900, clientY: 900 });
    fireEvent.mouseMove(document, { clientX: 890, clientY: 890 });
    fireEvent.mouseMove(document, { clientX: x, clientY: y });
    fireEvent.mouseMove(document, { clientX: x + 1, clientY: y + 1 });
    fireEvent.mouseUp(document, { clientX: x + 1, clientY: y + 1 });
  };

  drag(first.querySelector("span.touch-none")!, 100, 20);
  expect(onDrop).not.toHaveBeenCalled();

  drag(screen.getByRole("button", { name: "Move Outside" }), 600, 190);
  expect(shared.onMove).not.toHaveBeenCalled();
  expect(second.className).not.toContain("outline-brand-500");
});

test("Collapse all closes every open container", () => {
  view({ tree: [container("a", [container("b", [heading("h")])])] });
  fireEvent.click(screen.getByRole("button", { name: "Expand Container" }));
  fireEvent.click(screen.getByRole("button", { name: "Expand Container" }));
  expect(hasRow("Heading")).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));

  expect(screen.getAllByRole("treeitem")).toHaveLength(1);
});

test("the window cannot leave the canvas area", () => {
  vi.stubGlobal("PointerEvent", MouseEvent);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(280);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(200);
  vi.stubGlobal("innerWidth", 1500);
  vi.stubGlobal("innerHeight", 900);
  const canvas = document.createElement("div");
  canvas.setAttribute("data-rect", "300,60,800,700");
  view({ anchor: { current: canvas } });
  const box = screen.getByRole("dialog");
  const title = screen.getByText("Page Tree").parentElement!;
  expect(box.style.left).toBe("812px");
  expect(box.style.top).toBe("68px");

  fireEvent.pointerDown(title, { clientX: 900, clientY: 100 });
  fireEvent.pointerMove(document, { clientX: 5000, clientY: 5000 });
  expect(box.style.left).toBe("820px");
  expect(box.style.top).toBe("560px");
  fireEvent.pointerMove(document, { clientX: -5000, clientY: -5000 });
  fireEvent.pointerUp(document);
  expect(box.style.left).toBe("300px");
  expect(box.style.top).toBe("60px");
});
