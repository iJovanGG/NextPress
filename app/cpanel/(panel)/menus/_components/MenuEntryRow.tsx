"use client";

import { useDraggable, useDroppable } from "@dnd-kit/core";
import { DangerAdminButton } from "NextPress/cpanel-components/AdminButton";
import { customUrlError } from "NextPress/menus/customUrl";
import type { EditorMenuEntry } from "../menuEditorTypes";
import { FIELD, INDENT, type DragData } from "./shared";

export default function MenuEntryRow({
  entry,
  collapsed,
  open,
  checked,
  onToggleOpen,
  onToggleChecked,
  onSelectRange,
  onUpdate,
  onRemove,
}: {
  entry: EditorMenuEntry;
  collapsed: boolean;
  open: boolean;
  checked: boolean;
  onToggleOpen: () => void;
  onToggleChecked: () => void;
  onSelectRange: () => void;
  onUpdate: (patch: Partial<EditorMenuEntry>) => void;
  onRemove: () => void;
}) {
  const drag = useDraggable({
    id: entry.key,
    data: { kind: "entry", depth: entry.depth, label: entry.label } satisfies DragData,
  });
  const drop = useDroppable({ id: entry.key });

  const missingLabel = entry.label.trim() === "";
  const urlError = entry.customUrl === null ? null : customUrlError(entry.customUrl);

  // Collapsed, not display:none: dnd-kit re-measures the dragged row, and an
  // unrendered one measures at the page corner, where the overlay then sits.
  return (
    <div
      ref={(node) => {
        drag.setNodeRef(node);
        drop.setNodeRef(node);
      }}
      className={collapsed ? "h-0 overflow-hidden" : undefined}
    >
      <div
        style={{ marginLeft: entry.depth * INDENT }}
        // Ctrl or Cmd toggles the entry and Shift selects a range, wherever on
        // the card the click lands, so the card's own controls do not see it.
        onClickCapture={(event) => {
          if (!event.shiftKey && !event.ctrlKey && !event.metaKey) return;
          event.preventDefault();
          event.stopPropagation();
          if (event.shiftKey) onSelectRange();
          else onToggleChecked();
        }}
        // Stops Shift-click from selecting the text between the two entries.
        onMouseDownCapture={(event) => {
          if (event.shiftKey) event.preventDefault();
        }}
        className={`rounded-lg border bg-white text-base shadow-theme-xs dark:bg-gray-900 ${
          missingLabel || urlError ? "border-error-500" : "border-gray-200 dark:border-gray-800"
        }`}
      >
        <div className="flex items-center gap-3 px-3 py-3">
          <button
            type="button"
            aria-label="Drag to move"
            className="cursor-grab px-1 text-xl text-gray-400"
            {...drag.listeners}
            {...drag.attributes}
          >
            ⠿
          </button>
          <input
            type="checkbox"
            aria-label="Select for bulk delete"
            checked={checked}
            onChange={onToggleChecked}
            className="size-5 shrink-0"
          />
          <button
            type="button"
            onClick={onToggleOpen}
            className="flex flex-1 items-center gap-2 text-left"
          >
            <span className={missingLabel ? "italic text-error-600" : undefined}>
              {missingLabel ? "(no label)" : entry.label}
            </span>
            <EntryDetail entry={entry} />
          </button>
        </div>

        {open && (
          <div className="flex flex-col gap-2 border-t border-gray-200 px-2 py-2 dark:border-gray-800">
            <div className="flex items-end gap-2">
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-400">Label</span>
                <input
                  value={entry.label}
                  onChange={(event) => onUpdate({ label: event.target.value })}
                  className={FIELD}
                  autoFocus
                />
              </label>
              {entry.customUrl !== null && (
                <label className="flex flex-1 flex-col gap-1">
                  <span className="text-xs font-medium text-gray-700 dark:text-gray-400">URL</span>
                  <input
                    value={entry.customUrl}
                    onChange={(event) => onUpdate({ customUrl: event.target.value })}
                    className={FIELD}
                  />
                </label>
              )}
              <DangerAdminButton size="sm" onClick={onRemove}>
                Delete
              </DangerAdminButton>
            </div>
            {entry.customUrl !== null && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={entry.openInNewTab}
                  onChange={(event) => onUpdate({ openInNewTab: event.target.checked })}
                />
                Open in new tab
              </label>
            )}
            {urlError && <p className="text-xs text-error-600">{urlError}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function EntryDetail({ entry }: { entry: EditorMenuEntry }) {
  if (entry.functionName !== null) {
    return entry.inactive ? (
      <span className="text-xs text-error-600">(inactive)</span>
    ) : (
      <span className="text-xs text-gray-500 dark:text-gray-400">(functional)</span>
    );
  }

  if (entry.customUrl !== null) {
    return <span className="text-xs text-gray-500 dark:text-gray-400">{entry.customUrl}</span>;
  }

  return entry.routeId === null ? (
    <span className="text-xs text-error-600">(deleted page)</span>
  ) : (
    <span className="text-xs text-gray-500 dark:text-gray-400">/{entry.urlPath}</span>
  );
}
