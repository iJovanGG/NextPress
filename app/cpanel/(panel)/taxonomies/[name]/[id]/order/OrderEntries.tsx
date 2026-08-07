"use client";

import type { ReactNode } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import PageStatusBadge from "NextPress/cpanel-components/PageStatusBadge";
import type { OrderPageEntry } from "NextPress/db/queries/termPageOrder";
import type { DropTarget } from "./pendingMoves";

// `from` says where the drag started: a list entry or a card in the container.
export interface DragData {
  from: "list" | "held";
  entry: OrderPageEntry;
}

export type DropData = { target: DropTarget } | { container: true };

const CELL = "px-5 py-3.5";

function Cells({ item, typeLabel, handle }: { item: OrderPageEntry; typeLabel: string; handle: ReactNode }) {
  return (
    <>
      <td className={`${CELL} w-10`}>{handle}</td>
      <td className={`${CELL} font-medium`}>{item.title}</td>
      <td className={CELL}>{typeLabel}</td>
      <td className={CELL}>
        <PageStatusBadge status={item.status} />
      </td>
    </>
  );
}

// A line above or below the entry shows where the dragged page will land.
const MARK = {
  before: "[&>td]:border-t-2 [&>td]:border-t-brand-500",
  after: "[&>td]:border-b-2 [&>td]:border-b-brand-500",
};

export function OrderEntry({
  item,
  typeLabel,
  mark,
}: {
  item: OrderPageEntry;
  typeLabel: string;
  mark?: "before" | "after";
}) {
  const drag = useDraggable({
    id: `list-${item.pageTermId}`,
    data: { from: "list", entry: item } satisfies DragData,
  });
  const drop = useDroppable({
    id: `entry-${item.pageTermId}`,
    data: { target: { pageTermId: item.pageTermId } } satisfies DropData,
  });

  return (
    <tr
      ref={(node) => {
        drag.setNodeRef(node);
        drop.setNodeRef(node);
      }}
      className={`border-b border-gray-100 last:border-0 dark:border-white/5 ${drag.isDragging ? "opacity-40" : ""} ${mark ? MARK[mark] : ""}`}
    >
      <Cells
        item={item}
        typeLabel={typeLabel}
        handle={
          <button
            type="button"
            aria-label="Drag to move"
            className="cursor-grab px-1 text-xl text-gray-400"
            {...drag.listeners}
            {...drag.attributes}
          >
            ⠿
          </button>
        }
      />
    </tr>
  );
}

// A page held in the container keeps its old place here, faded and out of reach.
export function GhostEntry({ item, typeLabel }: { item: OrderPageEntry; typeLabel: string }) {
  return (
    <tr className="pointer-events-none border-b border-gray-100 opacity-40 last:border-0 dark:border-white/5">
      <Cells item={item} typeLabel={typeLabel} handle={<span className="px-1 text-xl text-gray-400">⠿</span>} />
    </tr>
  );
}

export function HeldContainer({ children }: { children: ReactNode }) {
  const drop = useDroppable({ id: "container", data: { container: true } satisfies DropData });

  return (
    <aside
      ref={(node) => drop.setNodeRef(node)}
      className={`flex min-h-40 flex-col gap-2 rounded-xl border border-dashed p-3 ${
        drop.isOver ? "border-brand-500 bg-brand-50 dark:bg-brand-500/10" : "border-gray-300 dark:border-gray-700"
      }`}
    >
      <h2 className="text-sm font-medium text-gray-700 dark:text-gray-300">Held pages</h2>
      {children}
    </aside>
  );
}

export function HeldCard({ entry, onClear }: { entry: OrderPageEntry; onClear: () => void }) {
  const drag = useDraggable({
    id: `held-${entry.pageTermId}`,
    data: { from: "held", entry } satisfies DragData,
  });

  return (
    <div
      ref={(node) => drag.setNodeRef(node)}
      className={`flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-800 dark:bg-gray-900 ${
        drag.isDragging ? "opacity-40" : ""
      }`}
    >
      <button
        type="button"
        aria-label="Drag to move"
        className="cursor-grab text-xl text-gray-400"
        {...drag.listeners}
        {...drag.attributes}
      >
        ⠿
      </button>
      <span className="min-w-0 flex-1 truncate">{entry.title}</span>
      <button
        type="button"
        aria-label="Remove from held pages"
        onClick={onClear}
        className="cursor-pointer px-1 text-lg leading-none text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
      >
        ×
      </button>
    </div>
  );
}
