// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi, type Mock } from "vitest";
import type { ReactNode } from "react";
import BuilderDragContext from "NextPress/page-builder/canvas/BuilderDragContext";
import BuilderPanel from "NextPress/page-builder/components/BuilderPanel";
import BuilderChrome from "NextPress/page-builder/components/BuilderChrome";
import ChildrenWrapperBuilder from "NextPress/page-builder/elements/components/ChildrenWrapper.builder";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";

const HEADING: SerializedPageElement = {
  id: "blog:heading",
  label: "Heading",
  elementType: "element",
  hasChildren: false,
  childrenType: "*",
  settings: [],
  styleSettings: [],
};

// jsdom has no layout, so each box gives its rect as "left,top,width,height".
beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const [left, top, width, height] = (this.getAttribute("data-rect") ?? "0,0,0,0").split(",").map(Number);
    return { left, top, width, height, x: left, y: top, right: left + width, bottom: top + height, toJSON: () => ({}) };
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Canvas({ children }: { children: ReactNode }) {
  return (
    <BuilderDragContext elementById={(id) => (id === HEADING.id ? HEADING : undefined)}>
      <BuilderPanel elements={[HEADING]} onCollapse={() => {}} />
      {children}
    </BuilderDragContext>
  );
}

// An element box with a children wrapper, as the canvas renders a container.
function Box({
  rect,
  onDrop,
  accepts,
  children,
}: {
  rect: string;
  onDrop: Mock;
  accepts?: string;
  children: ReactNode;
}) {
  return (
    <div data-element-id="core:container" data-rect={rect}>
      <ChildrenWrapperBuilder accepts={accepts} onDropElement={onDrop}>
        {children}
      </ChildrenWrapperBuilder>
    </div>
  );
}

// The mouse sensor starts after 5px, then the drop goes where the pointer stops.
function drag(handle: Element, x: number, y: number) {
  fireEvent.mouseDown(handle, { button: 0, clientX: 600, clientY: 600 });
  fireEvent.mouseMove(document, { clientX: 590, clientY: 590 });
  fireEvent.mouseMove(document, { clientX: x, clientY: y });
  fireEvent.mouseUp(document, { clientX: x, clientY: y });
}

test("a drag from the panel adds the element at the drop position", () => {
  const onDrop = vi.fn();
  render(
    <Canvas>
      <Box rect="0,0,400,300" onDrop={onDrop}>
        <div data-rect="0,0,400,100" />
        <div data-rect="0,100,400,100" />
      </Box>
    </Canvas>
  );

  drag(screen.getByRole("button", { name: /Heading/ }), 200, 160);

  expect(onDrop).toHaveBeenCalledExactlyOnceWith("blog:heading", 2, undefined);
});

test("a drag of the chrome handle moves the node to the drop position", () => {
  const onDrop = vi.fn();
  render(
    <Canvas>
      <BuilderChrome label="Image" move={{ elementId: "core:image", key: "n1" }} />
      <Box rect="0,0,400,300" onDrop={onDrop}>
        <div data-rect="0,0,400,100" />
        <div data-rect="0,100,400,100" />
      </Box>
    </Canvas>
  );

  drag(screen.getByRole("button", { name: "Move Image" }), 200, 40);

  expect(onDrop).toHaveBeenCalledExactlyOnceWith("core:image", 0, "n1");
});

test("the innermost container under the pointer takes the drop", () => {
  const outer = vi.fn();
  const inner = vi.fn();
  render(
    <Canvas>
      <Box rect="0,0,400,300" onDrop={outer}>
        <Box rect="0,0,400,100" onDrop={inner}>
          <div data-rect="0,0,400,50" />
        </Box>
      </Box>
    </Canvas>
  );

  drag(screen.getByRole("button", { name: /Heading/ }), 200, 40);

  expect(inner).toHaveBeenCalledExactlyOnceWith("blog:heading", 1, undefined);
  expect(outer).not.toHaveBeenCalled();
});

test("an inner container that refuses the element leaves the drop to the outer one", () => {
  const outer = vi.fn();
  const inner = vi.fn();
  render(
    <Canvas>
      <Box rect="0,0,400,300" onDrop={outer}>
        <Box rect="0,0,400,100" onDrop={inner} accepts="core:container">
          <div data-rect="0,0,400,50" />
        </Box>
      </Box>
    </Canvas>
  );

  drag(screen.getByRole("button", { name: /Heading/ }), 200, 40);

  expect(outer).toHaveBeenCalledExactlyOnceWith("blog:heading", 0, undefined);
  expect(inner).not.toHaveBeenCalled();
});

test("a moved container does not take its own drop, so its parent takes it", () => {
  const outer = vi.fn();
  const moved = vi.fn();
  render(
    <Canvas>
      <Box rect="0,0,400,300" onDrop={outer}>
        <div data-element-id="core:container" data-rect="0,0,400,100">
          <BuilderChrome label="Container" move={{ elementId: "core:container", key: "n1" }} />
          <ChildrenWrapperBuilder onDropElement={moved}>
            <div data-rect="0,0,400,50" />
          </ChildrenWrapperBuilder>
        </div>
      </Box>
    </Canvas>
  );

  drag(screen.getByRole("button", { name: "Move Container" }), 200, 80);

  expect(outer).toHaveBeenCalledExactlyOnceWith("core:container", 1, "n1");
  expect(moved).not.toHaveBeenCalled();
});
