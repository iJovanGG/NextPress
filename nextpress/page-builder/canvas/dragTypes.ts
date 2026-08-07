import type { Collision } from "@dnd-kit/core";

// The drag-and-drop protocol between the element panel, the canvas, and every
// drop zone. Imported by components that never touch builder state, which is
// why it lives apart from the hook.

// What a drag carries: the element id, and for a move the node key.
export interface ElementDrag {
  elementId: string;
  key?: string;
  // Set on a drag that starts in the page tree, which only the tree accepts.
  fromTree?: boolean;
  // The box of the moved element. A drop inside it would put the node into itself.
  box?: () => Element | null;
}

export interface DropTarget {
  accepts: (drag: ElementDrag) => boolean;
}

// The collision detection puts the pointer into the collision, because the
// drag events give only a delta that includes the scroll.
export function dragPointer(event: { collisions: Collision[] | null }): { x: number; y: number } | undefined {
  return event.collisions?.[0]?.data?.pointer;
}

// childrenExclude is checked before childrenType, so it overrides "*".
export function acceptsChild(
  allowed: string | string[],
  childId: string,
  exclude?: string | string[]
) {
  if (exclude) {
    const denied = Array.isArray(exclude) ? exclude : [exclude];
    if (denied.includes(childId)) return false;
  }

  const list = Array.isArray(allowed) ? allowed : [allowed];
  return list.includes("*") || list.includes(childId);
}
