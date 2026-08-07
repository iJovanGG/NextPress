// What a draggable carries: its own drop handler, so the drag end does not
// switch on what was dragged.
export interface DragPayload {
  label: string;
  // `slot` is the position between fields that it was dropped on.
  drop: (slot: number) => void;
}

export const END_SLOT_ID = "end";
const BEFORE_PREFIX = "before:";

// The droppable id of the gap before a field.
export function beforeSlotId(fieldId: string): string {
  return `${BEFORE_PREFIX}${fieldId}`;
}

// The slot a droppable id means, or undefined when it is not a slot.
export function slotOf(droppableId: string, fieldIds: readonly string[]): number | undefined {
  if (droppableId === END_SLOT_ID) return fieldIds.length;
  if (!droppableId.startsWith(BEFORE_PREFIX)) return undefined;

  const index = fieldIds.indexOf(droppableId.slice(BEFORE_PREFIX.length));
  return index < 0 ? undefined : index;
}
