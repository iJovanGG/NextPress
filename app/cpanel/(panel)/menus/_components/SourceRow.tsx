"use client";

import { useDraggable } from "@dnd-kit/core";
import type { MenuSourceItem } from "../menuEditorTypes";
import type { DragData } from "./shared";

export default function SourceRow({
  item,
  checked,
  onToggle,
}: {
  item: MenuSourceItem;
  checked: boolean;
  onToggle: () => void;
}) {
  const { setNodeRef, listeners, attributes } = useDraggable({
    id: `source:${item.key}`,
    data: { kind: "source", item } satisfies DragData,
  });

  return (
    <li
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      // A press that does not move is a click; a move past the sensor's
      // distance starts a drag instead.
      onClick={onToggle}
      className={`flex cursor-grab items-center gap-2.5 px-3 py-2 text-sm ${
        checked ? "bg-brand-50 dark:bg-brand-500/12" : ""
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
        className="size-4 shrink-0"
        aria-label={`Select ${item.text}`}
      />
      <span className="truncate">{item.text}</span>
    </li>
  );
}
