"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
  type Modifier,
} from "@dnd-kit/core";
import { SecondaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import type { MenuItemInput } from "NextPress/db/queries/menus";
import { customUrlError } from "NextPress/menus/customUrl";
import {
  draggedSelection,
  dropSlot,
  nestEntries,
  placeBlock,
  removeEntries,
  selectRange,
  withoutBlocks,
  type DropSlot,
} from "NextPress/menus/menuEditorTree";
import { createMenu, deleteMenu, saveMenu } from "./actions";
import type { EditorMenuEntry, MenuSourceGroup, MenuSourceItem } from "./menuEditorTypes";
import CustomUrlPanel from "./_components/CustomUrlPanel";
import DragPreview from "./_components/DragPreview";
import MenuStructure from "./_components/MenuStructure";
import MenuToolbar from "./_components/MenuToolbar";
import SourceGroupPanel from "./_components/SourceGroupPanel";
import { END_ZONE, INDENT, type DragData } from "./_components/shared";
import { useFitToViewport } from "./_components/useFitToViewport";

// Pointer hits first; the keyboard sensor has no pointer, so it falls back to
// rectangles.
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

// Pixels from the preview's left edge to the cursor.
const PREVIEW_GRIP = 16;

// The overlay is as wide as the grabbed row, with the narrow preview at its
// left edge, and a nested entry's handle sits far from that edge. This puts the
// preview under the cursor wherever the row was held. A source's drop depth
// follows the moved rectangle, so it matches the preview.
const previewAtCursor: Modifier = ({
  activatorEvent,
  draggingNodeRect,
  overlayNodeRect,
  transform,
}) => {
  if (!draggingNodeRect || !(activatorEvent instanceof MouseEvent)) return transform;

  const height = overlayNodeRect?.height ?? draggingNodeRect.height;
  return {
    ...transform,
    x: transform.x + activatorEvent.clientX - draggingNodeRect.left - PREVIEW_GRIP,
    y: transform.y + activatorEvent.clientY - draggingNodeRect.top - height / 2,
  };
};

function pointerY(event: DragMoveEvent): number | undefined {
  const start = event.activatorEvent;
  return start instanceof MouseEvent
    ? start.clientY + event.delta.y
    : undefined;
}

export default function MenuEditor({
  names,
  selected,
  initialEntries,
  groups,
}: {
  names: string[];
  selected: string;
  initialEntries: EditorMenuEntry[];
  groups: MenuSourceGroup[];
}) {
  const router = useRouter();
  const [entries, setEntries] = useState(initialEntries);
  const [dirty, setDirty] = useState(false);
  // Checked source items, in the order they were checked: the order they drop in.
  const [checkedItems, setCheckedItems] = useState<MenuSourceItem[]>([]);
  const [checkedEntries, setCheckedEntries] = useState<Set<string>>(new Set());
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [dragging, setDragging] = useState<DragData | null>(null);
  const [draggingKeys, setDraggingKeys] = useState<ReadonlySet<string> | null>(null);
  const [slot, setSlot] = useState<DropSlot | null>(null);
  const [newName, setNewName] = useState("");
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  // dnd-kit's own ids come from a module counter, which differs between the
  // server render and hydration.
  const dndId = useId();
  // The entry last clicked to select, where a shift-click range starts.
  const anchorKey = useRef<string | null>(null);
  const sourcesRef = useRef<HTMLDivElement>(null);
  const sourcesHeight = useFitToViewport(sourcesRef);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor)
  );

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function change(next: EditorMenuEntry[]) {
    setEntries(next);
    setDirty(true);
    setMessage(null);
  }

  function leaveAllowed(): boolean {
    return !dirty || window.confirm("Discard the unsaved changes to this menu?");
  }

  function goToMenu(name: string) {
    router.push(`/cpanel/menus?menu=${encodeURIComponent(name)}`);
  }

  function project(event: DragMoveEvent): DropSlot | null {
    const { active, over, delta } = event;
    const data = active.data.current as DragData | undefined;
    const translated = active.rect.current.translated;
    if (!over || !data || !translated) return null;

    const rest =
      data.kind === "entry"
        ? withoutBlocks(entries, entryDragKeys(String(active.id))).rest
        : entries;

    const desiredDepth =
      data.kind === "entry"
        ? data.depth + Math.round(delta.x / INDENT)
        : Math.round((translated.left - over.rect.left) / INDENT);

    if (over.id === END_ZONE) return dropSlot(rest, null, false, desiredDepth);

    const overIndex = rest.findIndex((entry) => entry.key === over.id);
    if (overIndex === -1) return null;

    const y = pointerY(event) ?? translated.top + translated.height / 2;
    const below = y > over.rect.top + over.rect.height / 2;
    return dropSlot(rest, overIndex, below, desiredDepth);
  }

  // Holding a checked entry drags every checked entry; any other drags itself.
  function entryDragKeys(heldKey: string): ReadonlySet<string> {
    return checkedEntries.has(heldKey) ? checkedEntries : new Set([heldKey]);
  }

  function onDragStart(event: DragStartEvent) {
    const data = event.active.data.current as DragData;
    setDragging(data);
    setDraggingKeys(data.kind === "entry" ? entryDragKeys(String(event.active.id)) : null);
    setOpenKey(null);
  }

  function onDragMove(event: DragMoveEvent) {
    setSlot(project(event));
  }

  function onDragEnd(event: DragEndEvent) {
    const data = event.active.data.current as DragData;
    const target = project(event);
    setDragging(null);
    setDraggingKeys(null);
    setSlot(null);
    if (!target) return;

    if (data.kind === "entry") {
      const { block, rest } = withoutBlocks(entries, entryDragKeys(String(event.active.id)));
      change(placeBlock(rest, block, target));
      return;
    }

    const order = draggedSelection(
      checkedItems.map((item) => item.key),
      data.item.key
    );
    const itemByKey = new Map(
      [...checkedItems, data.item].map((item) => [item.key, item])
    );
    const added = order.map((key) => sourceEntry(itemByKey.get(key)!));

    change(placeBlock(entries, added, target));
    setCheckedEntries(new Set(added.map((entry) => entry.key)));
    setCheckedItems([]);
  }

  function addCheckedItems() {
    const added = checkedItems.map(sourceEntry);
    change([...entries, ...added]);
    setCheckedEntries(new Set(added.map((entry) => entry.key)));
    setCheckedItems([]);
  }

  function onDragCancel() {
    setDragging(null);
    setDraggingKeys(null);
    setSlot(null);
  }

  function toggleItem(item: MenuSourceItem) {
    setCheckedItems((current) =>
      current.some((checked) => checked.key === item.key)
        ? current.filter((checked) => checked.key !== item.key)
        : [...current, item]
    );
  }

  function selectEntryRange(key: string) {
    const anchor = anchorKey.current;
    if (anchor === null || !entries.some((entry) => entry.key === anchor)) {
      toggleEntry(key);
      return;
    }
    setCheckedEntries((current) => selectRange(entries, current, anchor, key));
  }

  function toggleEntry(key: string) {
    anchorKey.current = key;
    setCheckedEntries((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function removeKeys(keys: ReadonlySet<string>) {
    change(removeEntries(entries, keys));
    setCheckedEntries(
      (current) => new Set([...current].filter((key) => !keys.has(key)))
    );
  }

  function updateEntry(key: string, patch: Partial<EditorMenuEntry>) {
    change(entries.map((entry) => (entry.key === key ? { ...entry, ...patch } : entry)));
  }

  function addCustomUrl(label: string, customUrl: string, openInNewTab: boolean) {
    change([
      ...entries,
      {
        key: crypto.randomUUID(),
        depth: 0,
        leaf: false,
        label,
        routeId: null,
        urlPath: null,
        functionName: null,
        customUrl,
        openInNewTab,
        inactive: false,
      },
    ]);
  }

  function save() {
    if (entries.some((entry) => entry.label.trim() === "")) {
      setMessage({ text: "Every menu item needs a label.", error: true });
      return;
    }
    const badUrl = entries.find(
      (entry) => entry.customUrl !== null && customUrlError(entry.customUrl)
    );
    if (badUrl) {
      setMessage({ text: `"${badUrl.label}": ${customUrlError(badUrl.customUrl!)}`, error: true });
      return;
    }

    const tree = nestEntries(
      entries,
      (entry): MenuItemInput => ({
        label: entry.label,
        routeId: entry.routeId,
        functionName: entry.functionName,
        customUrl: entry.customUrl,
        openInNewTab: entry.openInNewTab,
        children: [],
      })
    );

    startTransition(async () => {
      const result = await saveMenu(selected, tree);
      if ("error" in result) {
        setMessage({ text: result.error, error: true });
        return;
      }
      setDirty(false);
      setMessage({ text: "Menu saved.", error: false });
    });
  }

  function create() {
    if (!leaveAllowed()) return;

    startTransition(async () => {
      const result = await createMenu(newName);
      if ("error" in result) {
        setMessage({ text: result.error, error: true });
        return;
      }
      setDirty(false);
      goToMenu(result.name);
    });
  }

  function remove() {
    if (!window.confirm(`Delete the menu "${selected}" and all its items?`)) return;

    startTransition(async () => {
      const result = await deleteMenu(selected);
      if ("error" in result) {
        setMessage({ text: result.error, error: true });
        return;
      }
      setDirty(false);
      router.push("/cpanel/menus");
    });
  }

  const draggedKeys = new Set(
    draggingKeys ? withoutBlocks(entries, draggingKeys).block.map((entry) => entry.key) : []
  );

  return (
    <div className="flex flex-col gap-6">
      <MenuToolbar
        names={names}
        selected={selected}
        newName={newName}
        pending={pending}
        onSelect={(name) => {
          if (leaveAllowed()) goToMenu(name);
        }}
        onNewNameChange={setNewName}
        onCreate={create}
        onDelete={remove}
        onSave={save}
      />

      {message && (
        <p
          role="status"
          className={message.error ? "text-sm text-error-600" : "text-sm text-success-600"}
        >
          {message.text}
        </p>
      )}

      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={collision}
        modifiers={[previewAtCursor]}
        onDragStart={onDragStart}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
      >
        <div className="grid gap-6 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          {/* Fits the space down to the viewport bottom, so the button stays in
              view, the cards scroll, and it follows the page while the menu is long. */}
          <div
            ref={sourcesRef}
            style={{ "--fit": sourcesHeight === undefined ? undefined : `${sourcesHeight}px` } as React.CSSProperties}
            className="flex flex-col gap-4 md:sticky md:top-4 md:h-[var(--fit,calc(100dvh-2rem))] md:self-start"
          >
            <div className="space-y-4 md:min-h-0 md:flex-1 md:overflow-y-auto">
              <CustomUrlPanel onAdd={addCustomUrl} />
              {groups.map((group) => (
                <SourceGroupPanel
                  key={group.key}
                  group={group}
                  checkedItems={checkedItems}
                  onToggle={toggleItem}
                />
              ))}
            </div>
            <SecondaryAdminButton
              className="w-full shrink-0"
              onClick={addCheckedItems}
              disabled={checkedItems.length === 0}
            >
              Add to menu
            </SecondaryAdminButton>
          </div>

          <MenuStructure
            entries={entries}
            draggedKeys={draggedKeys}
            slot={slot}
            openKey={openKey}
            checkedEntries={checkedEntries}
            onToggleOpen={(key) => setOpenKey(openKey === key ? null : key)}
            onToggleChecked={toggleEntry}
            onSelectRange={selectEntryRange}
            onUpdate={updateEntry}
            onRemove={removeKeys}
          />
        </div>

        <DragOverlay dropAnimation={null}>
          {dragging && (
            <DragPreview
              data={dragging}
              count={overlayCount(dragging, checkedItems, draggingKeys)}
            />
          )}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

// Siblings: a functional item takes no children, so none nests under one.
function sourceEntry(item: MenuSourceItem): EditorMenuEntry {
  return {
    key: crypto.randomUUID(),
    depth: 0,
    leaf: item.functionName !== null,
    label: item.label,
    routeId: item.routeId,
    urlPath: item.urlPath,
    functionName: item.functionName,
    customUrl: null,
    openInNewTab: false,
    inactive: false,
  };
}

function overlayCount(
  data: DragData,
  checkedItems: MenuSourceItem[],
  draggingKeys: ReadonlySet<string> | null
): number {
  if (data.kind === "entry") return draggingKeys?.size ?? 1;
  return draggedSelection(
    checkedItems.map((item) => item.key),
    data.item.key
  ).length;
}
