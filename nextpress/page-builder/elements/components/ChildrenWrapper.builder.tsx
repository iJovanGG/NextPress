"use client";

import { Children, useId, useLayoutEffect, useRef, useState, type Ref } from "react";
import { useDndMonitor, useDroppable, type DragMoveEvent } from "@dnd-kit/core";
import { acceptsChild, dragPointer, type DropTarget, type ElementDrag } from "../../canvas/dragTypes";
import { dropLayout, dropSpot, insertionLine, type Box } from "../../canvas/dropPosition";
import type { ChildrenWrapperProps } from "./ChildrenWrapper";

// A `contents` wrapper has no box: its parent lays out the children.
function layoutBox(wrapper: HTMLElement): HTMLElement {
  return getComputedStyle(wrapper).display === "contents" && wrapper.parentElement ? wrapper.parentElement : wrapper;
}

// The element's box also holds the gaps and the padding around the children.
// A locked element has no element id, so its layout box takes the drop.
function dropBox(wrapper: HTMLElement): HTMLElement {
  const layout = layoutBox(wrapper);
  return layout.closest<HTMLElement>("[data-element-id]") ?? layout;
}

// The children that the drop counts, without the builder's own boxes.
function droppableChildren(wrapper: HTMLElement): HTMLElement[] {
  return Array.from(wrapper.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement &&
      child.dataset.wrapperPlaceholder === undefined &&
      child.dataset.insertionLine === undefined
  );
}

interface Drop {
  index: number;
  // In viewport coordinates. Undefined when no child has a size.
  line?: Box;
}

// The same spot gives the same state, so a move that changes nothing renders nothing.
function sameDrop(a: Drop | null, b: Drop | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.index !== b.index) return false;
  return a.line?.left === b.line?.left && a.line?.top === b.line?.top && a.line?.width === b.line?.width && a.line?.height === b.line?.height;
}

function InsertionLine({ ref, className }: { ref?: Ref<HTMLDivElement>; className: string }) {
  return (
    <div
      ref={ref}
      data-insertion-line=""
      data-builder-ui=""
      aria-hidden="true"
      className={`${className} rounded bg-brand-500`}
    />
  );
}

export default function ChildrenWrapperBuilder({
  children,
  accepts: allowed = "*",
  excludes,
  full = false,
  locked = false,
  onDropElement,
  classes,
  end,
}: ChildrenWrapperProps) {
  const [drop, setDrop] = useState<Drop | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const { setNodeRef, isOver } = useDroppable({
    id,
    disabled: locked,
    data: {
      accepts: (drag) => !drag.fromTree && acceptsChild(allowed, drag.elementId, excludes) && (!full || drag.key !== undefined),
    } satisfies DropTarget,
  });

  useLayoutEffect(() => {
    if (wrapperRef.current) setNodeRef(dropBox(wrapperRef.current));
  }, [setNodeRef]);

  // The line is absolute, so it takes no place in the layout. Its offset parent
  // is known only after the render.
  useLayoutEffect(() => {
    const line = lineRef.current;
    if (!line || !drop?.line) return;
    const parent = line.offsetParent;
    const origin = parent?.getBoundingClientRect() ?? { left: 0, top: 0 };
    line.style.left = `${drop.line.left - origin.left - (parent?.clientLeft ?? 0) + (parent?.scrollLeft ?? 0)}px`;
    line.style.top = `${drop.line.top - origin.top - (parent?.clientTop ?? 0) + (parent?.scrollTop ?? 0)}px`;
    line.style.width = `${drop.line.width}px`;
    line.style.height = `${drop.line.height}px`;
  }, [drop]);

  const childArray = Children.toArray(children);
  // Ids are "<addon>:<element>"; the placeholder shows only the element half.
  const bare = (id: string) => id.slice(id.indexOf(":") + 1);
  const allowedLabel = Array.isArray(allowed)
    ? allowed.map(bare).join(" or ")
    : bare(allowed);

  // Undefined when this wrapper is not the drop target.
  const dropFor = (event: DragMoveEvent): Drop | undefined => {
    const wrapper = wrapperRef.current;
    const pointer = dragPointer(event);
    if (!wrapper || !pointer || event.over?.id !== id) return undefined;

    const boxes = droppableChildren(wrapper).map((child) => child.getBoundingClientRect());
    const layout = dropLayout(getComputedStyle(layoutBox(wrapper)));
    const spot = dropSpot(pointer.x, pointer.y, boxes, layout);
    if (!spot) return { index: boxes.length };
    return { index: spot.index, line: insertionLine(boxes[spot.nearest], layout.axis, spot.end) };
  };

  useDndMonitor({
    onDragMove: (event) => {
      const next = dropFor(event) ?? null;
      setDrop((current) => (sameDrop(current, next) ? current : next));
    },
    onDragEnd: (event) => {
      setDrop(null);
      const target = dropFor(event);
      const drag = event.active.data.current as ElementDrag | undefined;
      if (target && drag) onDropElement?.(drag.elementId, target.index, drag.key);
    },
    onDragCancel: () => setDrop(null),
  });

  return (
    <div
      data-accepts={
        locked ? undefined : Array.isArray(allowed) ? allowed.join(",") : allowed
      }
      ref={wrapperRef}
      className={classes ?? "contents"}
    >
      {childArray.length === 0 ? (
        locked ? null : (
        <div
          data-wrapper-placeholder=""
          data-builder-ui=""
          className="relative w-full py-2"
        >
          {end ?? (
            <p className="text-center text-xs text-gray-400">
              Drop {allowed === "*" ? "elements" : allowedLabel} here
            </p>
          )}
          {isOver && (
            <div className="absolute inset-x-0 top-1/2 -translate-y-1/2">
              <InsertionLine className="h-0.5 w-full" />
            </div>
          )}
        </div>
        )
      ) : (
        <>
          {childArray}
          {!locked && end}
          {drop?.line && <InsertionLine ref={lineRef} className="pointer-events-none absolute z-20" />}
        </>
      )}
    </div>
  );
}
