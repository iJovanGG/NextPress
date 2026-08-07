"use client";

import type { ReactNode } from "react";
import { DangerAdminButton } from "NextPress/cpanel-components/AdminButton";
import type { DropSlot } from "NextPress/menus/menuEditorTree";
import type { EditorMenuEntry } from "../menuEditorTypes";
import DropIndicator from "./DropIndicator";
import EndZone from "./EndZone";
import MenuEntryRow from "./MenuEntryRow";

export default function MenuStructure({
  entries,
  draggedKeys,
  slot,
  openKey,
  checkedEntries,
  onToggleOpen,
  onToggleChecked,
  onSelectRange,
  onUpdate,
  onRemove,
}: {
  entries: EditorMenuEntry[];
  draggedKeys: ReadonlySet<string>;
  slot: DropSlot | null;
  openKey: string | null;
  checkedEntries: ReadonlySet<string>;
  onToggleOpen: (key: string) => void;
  onToggleChecked: (key: string) => void;
  onSelectRange: (key: string) => void;
  onUpdate: (key: string, patch: Partial<EditorMenuEntry>) => void;
  onRemove: (keys: ReadonlySet<string>) => void;
}) {
  // The slot indexes the list without the dragged rows, so the count skips
  // them.
  const rows: ReactNode[] = [];
  let restIndex = 0;
  for (const entry of entries) {
    if (!draggedKeys.has(entry.key)) {
      if (slot?.index === restIndex) {
        rows.push(<DropIndicator key="indicator" depth={slot.depth} />);
      }
      restIndex++;
    }
    rows.push(
      <MenuEntryRow
        key={entry.key}
        entry={entry}
        collapsed={draggedKeys.has(entry.key)}
        open={openKey === entry.key}
        checked={checkedEntries.has(entry.key)}
        onToggleOpen={() => onToggleOpen(entry.key)}
        onToggleChecked={() => onToggleChecked(entry.key)}
        onSelectRange={() => onSelectRange(entry.key)}
        onUpdate={(patch) => onUpdate(entry.key, patch)}
        onRemove={() => onRemove(new Set([entry.key]))}
      />
    );
  }
  if (slot && slot.index === restIndex) {
    rows.push(<DropIndicator key="indicator" depth={slot.depth} />);
  }

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Menu structure</h2>
        {checkedEntries.size > 0 && (
          <DangerAdminButton size="sm" onClick={() => onRemove(checkedEntries)}>
            Delete selected ({checkedEntries.size})
          </DangerAdminButton>
        )}
      </div>
      <div className="flex flex-col gap-1">{rows}</div>
      {entries.length === 0 && <EndZone />}
    </section>
  );
}
