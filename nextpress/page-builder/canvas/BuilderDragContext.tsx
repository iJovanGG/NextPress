"use client";

import { useId, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type Modifier,
} from "@dnd-kit/core";
import SvgIcon from "NextPress/cpanel-components/SvgIcon";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import type { DropTarget, ElementDrag } from "./dragTypes";

// The boxes are read at each move, because the canvas scrolls during a drag.
// The drop zones are nested, so the innermost one that accepts the drag wins.
const innermostTarget: CollisionDetection = ({ active, droppableContainers, pointerCoordinates }) => {
  const drag = active.data.current as ElementDrag | undefined;
  if (!pointerCoordinates || !drag) return [];
  const { x, y } = pointerCoordinates;
  const moved = drag.box?.();

  const hits = droppableContainers.filter((zone) => {
    const node = zone.node.current;
    if (!node || moved?.contains(node)) return false;
    const rect = node.getBoundingClientRect();
    const inside = x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    return inside && (zone.data.current as DropTarget | undefined)?.accepts(drag) === true;
  });
  // A tree row floats over the canvas, so its zone wins over the canvas zones under it.
  const treeHits = hits.filter((hit) => (hit.data.current as { tree?: boolean } | undefined)?.tree);
  if (treeHits.length > 0) return [{ id: treeHits[0].id, data: { pointer: pointerCoordinates } }];
  const innermost = hits.find((hit) => !hits.some((other) => other !== hit && hit.node.current!.contains(other.node.current)));
  return innermost ? [{ id: innermost.id, data: { pointer: pointerCoordinates } }] : [];
};

function startPoint(event: Event | null): { x: number; y: number } | undefined {
  // Both checks guard their global: this runs during server-side rendering too,
  // where neither MouseEvent nor TouchEvent exists.
  if (typeof MouseEvent !== "undefined" && event instanceof MouseEvent) {
    return { x: event.clientX, y: event.clientY };
  }
  if (typeof TouchEvent !== "undefined" && event instanceof TouchEvent && event.touches[0]) {
    return { x: event.touches[0].clientX, y: event.touches[0].clientY };
  }
  return undefined;
}

// The overlay box starts on the dragged item, wherever the pointer grabbed it.
// This moves the center of the box under the pointer.
const centerOnPointer: Modifier = ({ activatorEvent, activeNodeRect, transform }) => {
  const start = startPoint(activatorEvent);
  if (!start || !activeNodeRect) return transform;
  return {
    ...transform,
    x: transform.x + start.x - activeNodeRect.left - activeNodeRect.width / 2,
    y: transform.y + start.y - activeNodeRect.top - activeNodeRect.height / 2,
  };
};

// The overlay box has the size of the dragged item, which is small for the move handle.
function DragPreview({ element }: { element: SerializedPageElement | undefined }) {
  return (
    <div className="flex w-max items-center gap-2 whitespace-nowrap rounded-lg border border-brand-300 bg-white px-3 py-2 text-theme-xs font-medium text-gray-700 shadow-lg dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200">
      {element?.icon && <SvgIcon svg={element.icon} className="size-4" />}
      {element?.label ?? "Element"}
    </div>
  );
}

// One context for the panel and the canvas. A touch drag starts after a short
// press, so the panel list still scrolls with touch.
export default function BuilderDragContext({
  elementById,
  onDraggingChange,
  children,
}: {
  elementById: (id: string) => SerializedPageElement | undefined;
  onDraggingChange?: (dragging: boolean) => void;
  children: ReactNode;
}) {
  // dnd-kit's own ids come from a module counter, which differs between the
  // server render and hydration.
  const id = useId();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } })
  );
  const [dragged, setDraggedState] = useState<ElementDrag | null>(null);
  const setDragged = (drag: ElementDrag | null) => {
    setDraggedState(drag);
    onDraggingChange?.(drag !== null);
  };

  return (
    <DndContext
      id={id}
      sensors={sensors}
      collisionDetection={innermostTarget}
      onDragStart={(event) => setDragged(event.active.data.current as ElementDrag)}
      onDragEnd={() => setDragged(null)}
      onDragCancel={() => setDragged(null)}
    >
      {children}
      {/* The element under the pointer sets the cursor, which over text is the text cursor. */}
      {dragged && <style>{"*{cursor:grabbing!important}"}</style>}
      <DragOverlay dropAnimation={null} modifiers={[centerOnPointer]} className="flex items-center justify-center">
        {dragged && <DragPreview element={elementById(dragged.elementId)} />}
      </DragOverlay>
    </DndContext>
  );
}
