"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  MouseSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import MediaLibrary from "NextPress/cpanel-components/media/MediaLibrary";
import type { MediaLibraryConfig } from "NextPress/cpanel-components/media/types";
import type { MediaListItem } from "NextPress/db/queries/media";
import type { TableQuery, TableResult } from "NextPress/cpanel-components/table/types";
import AdminButton, { PrimaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import { ErrorAlert } from "NextPress/cpanel-components/AdminAlert";
import { CloseIcon } from "NextPress/cpanel-components/icons";
import { fetchMedia, pickManyMedia, requestUpload } from "NextPress/media/actions";
import { NextpressMedia } from "NextPress/media/NextpressMedia";
import type { PickedMedia } from "NextPress/media/pickedMedia";

// Hidden rather than unmounted on close, so the library keeps its page and
// search. Above the builder modals (z-72): a picker can open from the page settings modal.
// A library tile clicked this session, not yet resolved into a full picked
// file. Apply resolves it in one batch call; until then it carries only the id.
interface PendingItem {
  mediaId: number;
}

type ChosenItem = PickedMedia | PendingItem;

function isPlaceholder(item: ChosenItem): item is PendingItem {
  return !("sizes" in item);
}

// Excluding PendingItem from the union gives never, because PendingItem's
// lone field also exists on PickedMedia -- so the chosen section's render
// checks the PickedMedia side directly instead of negating isPlaceholder.
function isPicked(item: ChosenItem): item is PickedMedia {
  return "sizes" in item;
}

// One entry of the chosen section. The removed flag lives here rather than on
// the item itself, so Apply and the count line read one list.
interface ChosenEntry {
  item: ChosenItem;
  removed: boolean;
}

// Moves the entry at fromId to the position of toId. A no-op id or missing
// entry returns the input unchanged.
function reorder(entries: ChosenEntry[], fromId: number, toId: number): ChosenEntry[] {
  const from = entries.findIndex((entry) => entry.item.mediaId === fromId);
  const to = entries.findIndex((entry) => entry.item.mediaId === toId);
  if (from === -1 || to === -1 || from === to) return entries;

  const reordered = entries.slice();
  const [moved] = reordered.splice(from, 1);
  reordered.splice(to, 0, moved);
  return reordered;
}

// One chosen tile: droppable on the li (so dropping anywhere on a neighbor
// reorders to its position) and draggable from a dedicated handle, not the
// whole li, so the handle doesn't fight the thumbnail toggle and the X
// button for the click. Prior art for the handle: BuilderChrome's MoveHandle.
function ChosenTile({
  id,
  name,
  thumb,
  removed,
  onToggleRemoved,
  children,
}: {
  id: string;
  name: string;
  thumb: ReactNode;
  removed: boolean;
  onToggleRemoved: () => void;
  children: ReactNode;
}) {
  const { setNodeRef: setDropRef } = useDroppable({ id });
  const { setNodeRef: setDragRef, listeners, attributes } = useDraggable({ id });

  return (
    <li
      ref={setDropRef}
      data-removed={removed}
      className={`relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded bg-gray-100 dark:bg-gray-800 ${
        removed ? "opacity-40" : ""
      }`}
    >
      <button
        type="button"
        title={name}
        onClick={onToggleRemoved}
        className="flex size-full items-center justify-center"
      >
        {thumb}
      </button>

      {children}

      <span
        ref={setDragRef}
        {...attributes}
        {...listeners}
        role="button"
        aria-label={`Reorder ${name}`}
        className="absolute bottom-1 left-1 z-10 flex size-5 cursor-grab touch-none items-center justify-center rounded bg-white/90 text-gray-600 shadow active:cursor-grabbing dark:bg-gray-900/90 dark:text-gray-300"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3 fill-current">
          <path d="M8 1 5.5 3.5h5L8 1zm0 14 2.5-2.5h-5L8 15zM1 8l2.5 2.5v-5L1 8zm14 0-2.5-2.5v5L15 8z" />
        </svg>
      </span>
    </li>
  );
}

function entryName(entry: ChosenEntry, loaded: ReadonlyMap<number, MediaListItem>): string {
  const item = entry.item;
  return isPicked(item) ? item.filename : loaded.get(item.mediaId)?.filename ?? "";
}

// The thumb, else the full file for an image. Nothing for a file that is not
// an image, or a pending item whose media has not loaded yet.
function entryThumb(entry: ChosenEntry, loaded: ReadonlyMap<number, MediaListItem>): string | undefined {
  const item = entry.item;
  if (!isPicked(item)) return loaded.get(item.mediaId)?.thumbUrl;

  const media = new NextpressMedia(item);
  if (item.sizes.thumb) return media.url("thumb");
  return item.mimeType.startsWith("image/") ? media.url("full") : undefined;
}

export default function GalleryModal({
  open,
  mediaTypes,
  minItems,
  maxItems,
  value,
  onApply,
  onClose,
}: {
  open: boolean;
  mediaTypes: string[];
  minItems?: number;
  maxItems?: number;
  value: PickedMedia[];
  onApply: (value: PickedMedia[] | undefined) => void;
  onClose: () => void;
}) {
  // Seeded from the control's value each time the modal opens, so a cancelled
  // edit never leaks into the next one.
  const [chosen, setChosen] = useState<ChosenEntry[]>(() =>
    value.map((item) => ({ item, removed: false }))
  );
  const [items, setItems] = useState<ReadonlyMap<number, MediaListItem>>(new Map());
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the draft when the dialog opens.
    if (open) setChosen(value.map((item) => ({ item, removed: false })));
    // Seeds only on the transition into the open state; `value` otherwise
    // changing while closed must not reach in and rewrite the live edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Selected in the library only when kept: a faded item's tile must show as
  // unselected, so a click on it restores rather than fully removing.
  const selectedIds = useMemo(
    () => new Set(chosen.filter((entry) => !entry.removed).map((entry) => entry.item.mediaId)),
    [chosen]
  );

  const kept = chosen.filter((entry) => !entry.removed).length;
  const removedCount = chosen.length - kept;

  // 0 is always applyable: it clears the field rather than tripping minItems.
  const limitMessage =
    kept > 0 && minItems !== undefined && kept < minItems
      ? `Choose at least ${minItems}`
      : maxItems !== undefined && kept > maxItems
        ? `Choose at most ${maxItems}`
        : undefined;

  const limitsLabel =
    minItems !== undefined || maxItems !== undefined
      ? ` (${minItems ?? 0} to ${maxItems ?? "∞"})`
      : "";

  const onTileClick = (id: number) => {
    setChosen((current) => {
      const index = current.findIndex((entry) => entry.item.mediaId === id);
      if (index === -1) return [...current, { item: { mediaId: id }, removed: false }];
      if (current[index].removed) {
        return current.map((entry, i) => (i === index ? { ...entry, removed: false } : entry));
      }
      return current.filter((entry) => entry.item.mediaId !== id);
    });
  };

  // The X and a click on a faded item both flip the same flag; the id keys
  // the lookup so the position never moves.
  const toggleRemoved = (id: number) => {
    setChosen((current) =>
      current.map((entry) => (entry.item.mediaId === id ? { ...entry, removed: !entry.removed } : entry))
    );
  };

  const clearChosen = () => {
    setChosen((current) => current.map((entry) => ({ ...entry, removed: true })));
  };

  // Mouse only, matching the ticket: no keyboard drag.
  const dragSensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }));

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setChosen((current) => reorder(current, Number(active.id), Number(over.id)));
  };

  // Wraps the library's fetch so pending items -- added this session, not yet
  // resolved into a PickedMedia -- can still show a filename and thumbnail.
  // Stable identity: MediaLibrary re-fetches when getData's reference
  // changes, and a drag re-renders this component on every pointer move.
  const getData = useCallback(async (query: TableQuery): Promise<TableResult<MediaListItem>> => {
    const result = await fetchMedia(query);
    setItems((current) => {
      const merged = new Map(current);
      for (const item of result.rows) merged.set(item.id, item);
      return merged;
    });
    return result;
  }, []);

  const config = useMemo<MediaLibraryConfig>(
    () => ({
      multipleSelect: true,
      mediaTypes,
      dropTarget: "container",
      syncUrl: false,
      hideDelete: true,
    }),
    [mediaTypes]
  );

  const apply = async () => {
    const keptEntries = chosen.filter((entry) => !entry.removed);
    const pendingIds = keptEntries.filter((entry) => isPlaceholder(entry.item)).map((entry) => entry.item.mediaId);

    setApplying(true);
    setError(undefined);
    try {
      const resolved = pendingIds.length > 0 ? await pickManyMedia(pendingIds) : [];
      const byId = new Map(resolved.map((item) => [item.mediaId, item]));

      const missing = pendingIds.filter((id) => !byId.has(id));
      if (missing.length > 0) {
        setChosen((current) =>
          current.map((entry) =>
            missing.includes(entry.item.mediaId) ? { ...entry, removed: true } : entry
          )
        );
        setError(
          missing.length === 1
            ? "1 file is no longer available."
            : `${missing.length} files are no longer available.`
        );
        return;
      }

      const final = keptEntries.map(({ item }) =>
        isPlaceholder(item) ? byId.get(item.mediaId)! : item
      );
      onApply(final.length > 0 ? final : undefined);
    } finally {
      setApplying(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose images"
      hidden={!open}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // React bubbles through the portal, so a host modal would close too.
        event.stopPropagation();
        onClose();
      }}
      onMouseDown={(event) => {
        // Only the backdrop closes, so a drag ending outside the panel does not.
        if (event.target === event.currentTarget) onClose();
      }}
      className="nextpress-gallery-modal fixed inset-0 z-74 flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-sm md:p-8"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-theme-xl dark:bg-gray-900">
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <MediaLibrary
            config={config}
            getData={getData}
            requestUpload={requestUpload}
            selectedIds={selectedIds}
            onTileClick={onTileClick}
          />

          <div
            role="group"
            aria-label="Chosen images"
            className="mt-6 border-t border-gray-200 pt-4 dark:border-gray-800"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-sm text-gray-600 dark:text-gray-400">
                {kept} chosen, {removedCount} removed{limitsLabel}
              </p>
              {chosen.length > 0 && (
                <AdminButton size="sm" onClick={clearChosen}>
                  Clear
                </AdminButton>
              )}
            </div>

            <DndContext sensors={dragSensors} collisionDetection={pointerWithin} onDragEnd={onDragEnd}>
              <ul
                role="list"
                aria-label="Chosen images"
                className="flex flex-wrap gap-3"
              >
                {chosen.map((entry) => {
                  const name = entryName(entry, items);
                  const thumb = entryThumb(entry, items);
                  const dragId = String(entry.item.mediaId);
                  return (
                    <ChosenTile
                      key={dragId}
                      id={dragId}
                      name={name}
                      removed={entry.removed}
                      onToggleRemoved={() => toggleRemoved(entry.item.mediaId)}
                      thumb={
                        thumb ? (
                          // Plain <img>: R2 serves through Cloudflare's CDN already.
                          <img src={thumb} alt="" className="size-full object-cover" />
                        ) : (
                          <span className="truncate px-1 text-[10px] text-gray-500 dark:text-gray-400">
                            {name}
                          </span>
                        )
                      }
                    >
                      <button
                        type="button"
                        aria-label={`Remove ${name}`}
                        onClick={() => toggleRemoved(entry.item.mediaId)}
                        className="absolute right-1 top-1 z-10 flex size-5 cursor-pointer items-center justify-center rounded bg-white/90 text-gray-600 shadow hover:text-gray-900 dark:bg-gray-900/90 dark:text-gray-300 dark:hover:text-gray-100"
                      >
                        <CloseIcon className="size-3" />
                      </button>
                    </ChosenTile>
                  );
                })}
              </ul>
            </DndContext>

            {limitMessage && (
              <p className="mt-2 text-sm text-error-500" role="alert">
                {limitMessage}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-gray-200 px-6 py-4 dark:border-gray-800">
          {error && <ErrorAlert className="mr-auto">{error}</ErrorAlert>}
          <AdminButton onClick={onClose}>Cancel</AdminButton>
          <PrimaryAdminButton disabled={applying || limitMessage !== undefined} onClick={() => void apply()}>
            Apply
          </PrimaryAdminButton>
        </div>
      </div>
    </div>,
    document.body
  );
}
