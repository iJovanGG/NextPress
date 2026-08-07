// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import BuilderDragContext from "NextPress/page-builder/canvas/BuilderDragContext";
import AddPlaceholder from "NextPress/page-builder/components/AddPlaceholder";
import ChildrenWrapperBuilder from "NextPress/page-builder/elements/components/ChildrenWrapper.builder";

afterEach(cleanup);

test("the placeholder has an Add element and an Add container button that call their callbacks", () => {
  const onAddElement = vi.fn();
  const onAddContainer = vi.fn();
  render(<AddPlaceholder onAddElement={onAddElement} onAddContainer={onAddContainer} />);

  fireEvent.click(screen.getByRole("button", { name: "Add element" }));
  fireEvent.click(screen.getByRole("button", { name: "Add container" }));

  expect(onAddElement).toHaveBeenCalledTimes(1);
  expect(onAddContainer).toHaveBeenCalledTimes(1);
});

test("the placeholder hides Add container when it gets no callback", () => {
  render(<AddPlaceholder onAddElement={() => {}} />);

  expect(screen.queryByRole("button", { name: "Add container" })).toBeNull();
});

test("a right click opens the menu at the pointer and stops the browser menu and the region", () => {
  const onOpenMenu = vi.fn();
  const onRegionMenu = vi.fn();
  render(
    <div onContextMenu={onRegionMenu}>
      <AddPlaceholder onAddElement={() => {}} onOpenMenu={onOpenMenu} />
    </div>
  );

  const notPrevented = fireEvent.contextMenu(screen.getByRole("button", { name: "Add element" }), { clientX: 30, clientY: 40 });

  expect(onOpenMenu).toHaveBeenCalledWith({ x: 30, y: 40 });
  expect(notPrevented).toBe(false);
  expect(onRegionMenu).not.toHaveBeenCalled();
});

test("a right click keeps the browser menu when there is no menu to show", () => {
  render(<AddPlaceholder onAddElement={() => {}} onOpenMenu={() => false} />);

  const notPrevented = fireEvent.contextMenu(screen.getByRole("button", { name: "Add element" }));

  expect(notPrevented).toBe(true);
});

function wrapper(children: React.ReactNode, end?: React.ReactNode) {
  return (
    <BuilderDragContext elementById={() => undefined}>
      <ChildrenWrapperBuilder end={end}>{children}</ChildrenWrapperBuilder>
    </BuilderDragContext>
  );
}

test("the end slot shows after the children", () => {
  render(wrapper(<p>child</p>, <p>end</p>));

  const texts = screen.getAllByText(/child|end/).map((node) => node.textContent);

  expect(texts).toEqual(["child", "end"]);
});

test("the end slot replaces the drop text of an empty wrapper", () => {
  render(wrapper(null, <p>end</p>));

  expect(screen.getByText("end")).toBeTruthy();
  expect(screen.queryByText(/Drop .* here/)).toBeNull();
});

test("an empty wrapper without an end slot keeps the drop text", () => {
  render(wrapper(null));

  expect(screen.getByText("Drop elements here")).toBeTruthy();
});

test("a click on a button does not select the element that holds the placeholder", () => {
  const onSelect = vi.fn();
  render(
    <div onClick={onSelect}>
      <AddPlaceholder onAddElement={() => {}} onAddContainer={() => {}} />
    </div>
  );

  fireEvent.click(screen.getByRole("button", { name: "Add element" }));
  fireEvent.click(screen.getByRole("button", { name: "Add container" }));

  expect(onSelect).not.toHaveBeenCalled();
});
