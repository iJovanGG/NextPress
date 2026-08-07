"use client";

import { useDraggable } from "@dnd-kit/core";
import SvgIcon from "NextPress/cpanel-components/SvgIcon";
import { FORM_CATALOG, type FormCatalogEntry } from "../formCatalog";
import { FORM_ICONS } from "../formIcons";
import type { DragPayload } from "./dragPayload";

export default function CatalogPanel({
  onAdd,
}: {
  // Called with the entry and the slot to place it in.
  onAdd: (entry: FormCatalogEntry, slot: number) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 p-3">
      {FORM_CATALOG.map((entry) => (
        <CatalogItem key={entry.id} entry={entry} onAdd={onAdd} />
      ))}
    </div>
  );
}

// No `touch-action: none`, so the list scrolls with touch.
function CatalogItem({
  entry,
  onAdd,
}: {
  entry: FormCatalogEntry;
  onAdd: (entry: FormCatalogEntry, slot: number) => void;
}) {
  const { setNodeRef, listeners, attributes } = useDraggable({
    id: `catalog:${entry.id}`,
    data: { label: entry.label, drop: (slot) => onAdd(entry, slot) } satisfies DragPayload,
  });

  return (
    <button
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      type="button"
      className="flex aspect-square cursor-grab select-none flex-col items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:border-brand-300 hover:text-brand-500 active:cursor-grabbing dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-400 dark:hover:border-gray-700 dark:hover:text-white"
    >
      <SvgIcon svg={FORM_ICONS[entry.icon]} className="size-6" />
      <span className="px-1 text-center text-theme-xs font-medium leading-tight">{entry.label}</span>
    </button>
  );
}
