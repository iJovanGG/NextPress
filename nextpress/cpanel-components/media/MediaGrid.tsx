"use client";

import type { MediaListItem } from "NextPress/db/queries/media";
import FileIcon from "NextPress/components/FileIcon";
import { formatBytes } from "NextPress/helpers/format";
import { PHASE_LABELS, type PendingTile } from "./types";

const TILE_SHELL =
  "nextpress-media-tile-button group relative flex w-full cursor-pointer flex-col overflow-hidden rounded-xl border bg-white text-left transition dark:bg-white/3";

const PREVIEW_SHELL =
  "nextpress-media-tile-preview flex aspect-square items-center justify-center overflow-hidden bg-gray-100 dark:bg-gray-900";

// The checkerboard behind a transparent image, so alpha reads as alpha rather
// than as white.
const CHECKER = {
  backgroundImage:
    "repeating-conic-gradient(rgba(128,128,128,.12) 0% 25%, transparent 0% 50%)",
  backgroundSize: "16px 16px",
} as const;

function TileMeta({ name, detail }: { name: string; detail: string }) {
  return (
    <span className="nextpress-media-tile-meta flex flex-col gap-0.5 border-t border-gray-200 p-2 dark:border-gray-800">
      <span className="nextpress-media-tile-name truncate text-xs font-medium text-gray-900 dark:text-gray-100">
        {name}
      </span>
      <span className="nextpress-media-tile-size text-[11px] text-gray-500 dark:text-gray-400">
        {detail}
      </span>
    </span>
  );
}

// An upload before it is a record. Rendered in the grid rather than in a strip of
// its own, so a file appears where it will end up.
function PendingTileView({
  tile,
  onCancel,
  onDismiss,
}: {
  tile: PendingTile;
  onCancel: (tempId: string) => void;
  onDismiss: (tempId: string) => void;
}) {
  const failed = tile.phase === "failed";

  // Cancelling is only honest before the record exists; past that the objects may
  // already be in the bucket and the sweep owns them.
  const removable = failed || tile.phase === "queued";

  return (
    <li className="nextpress-media-tile">
      <div
        className={`${TILE_SHELL} cursor-default ${
          failed
            ? "border-error-400 dark:border-error-700"
            : "border-gray-200 dark:border-gray-800"
        }`}
      >
        {removable && (
          <button
            type="button"
            onClick={() => (failed ? onDismiss : onCancel)(tile.tempId)}
            aria-label={failed ? `Dismiss ${tile.filename}` : `Cancel ${tile.filename}`}
            className="absolute right-1 top-1 z-10 flex size-5 cursor-pointer items-center justify-center rounded bg-white/90 text-xs text-gray-600 shadow hover:text-gray-900 dark:bg-gray-900/90 dark:text-gray-300 dark:hover:text-gray-100"
          >
            &times;
          </button>
        )}

        <span className={PREVIEW_SHELL} style={CHECKER}>
          <span
            className={
              failed
                ? "text-xs font-medium text-error-600 dark:text-error-400"
                : "text-xs font-medium text-gray-500 dark:text-gray-400"
            }
          >
            {PHASE_LABELS[tile.phase]}
            {!failed && <span className="nextpress-media-tile-ellipsis">...</span>}
          </span>
        </span>

        <TileMeta name={tile.filename} detail={tile.error ?? PHASE_LABELS[tile.phase]} />
      </div>
    </li>
  );
}

function ItemTileView({
  item,
  selected,
  selectable,
  onOpen,
  onToggle,
}: {
  item: MediaListItem;
  selected: boolean;
  selectable: boolean;
  onOpen: (id: number) => void;
  onToggle: (id: number, extend: boolean) => void;
}) {
  return (
    <li className="nextpress-media-tile">
      <div
        className={`${TILE_SHELL} ${
          selected
            ? "border-brand-500 ring-2 ring-brand-500/40"
            : "border-gray-200 hover:border-brand-500 hover:shadow-theme-md dark:border-gray-800 dark:hover:border-brand-500"
        }`}
      >
        {selectable && (
          <button
            type="button"
            role="checkbox"
            aria-checked={selected}
            aria-label={`Select ${item.filename}`}
            onClick={(event) => onToggle(item.id, event.shiftKey)}
            className={`absolute right-1 top-1 z-10 flex size-5 cursor-pointer items-center justify-center rounded border bg-white/90 text-[11px] leading-none shadow dark:bg-gray-900/90 ${
              selected
                ? "border-brand-500 text-brand-500 dark:text-brand-400"
                : "border-gray-300 opacity-0 transition group-hover:opacity-100 focus:opacity-100 dark:border-gray-600"
            }`}
          >
            {/* Rendered only when checked: a hidden glyph still reaches the
                accessible name, which would announce every tile as selected. */}
            {selected && <span aria-hidden>&#10003;</span>}
          </button>
        )}

        <button
          type="button"
          // Ctrl and shift select; a plain click always opens details, even
          // while a selection exists, so inspecting never clears it.
          onClick={(event) => {
            if (selectable && (event.ctrlKey || event.metaKey || event.shiftKey)) {
              onToggle(item.id, event.shiftKey);
              return;
            }
            onOpen(item.id);
          }}
          className="flex w-full cursor-pointer flex-col text-left"
        >
          <span className={PREVIEW_SHELL} style={CHECKER}>
            {item.mimeType.startsWith("image/") ? (
              // Plain <img>: R2 serves through Cloudflare's CDN already, so
              // next/image would add an optimisation hop through this server.
              <img
                src={item.thumbUrl}
                alt={item.filename}
                loading="lazy"
                className="nextpress-media-tile-img size-full object-cover transition group-hover:scale-105"
              />
            ) : (
              <FileIcon
                filename={item.filename}
                className="nextpress-media-tile-icon size-2/5 text-gray-400 dark:text-gray-500"
              />
            )}
          </span>

          <TileMeta name={item.filename} detail={formatBytes(item.size)} />
        </button>
      </div>
    </li>
  );
}

// The thumbnail view. Uploads render as tiles alongside the items they are
// becoming, newest first.
export default function MediaGrid({
  items,
  pending,
  selected,
  selectable,
  loading,
  emptyMessage,
  onOpen,
  onToggle,
  onCancel,
  onDismiss,
}: {
  items: MediaListItem[];
  pending: PendingTile[];
  selected: ReadonlySet<number>;
  selectable: boolean;
  loading: boolean;
  emptyMessage: string;
  onOpen: (id: number) => void;
  onToggle: (id: number, extend: boolean) => void;
  onCancel: (tempId: string) => void;
  onDismiss: (tempId: string) => void;
}) {
  if (loading && items.length === 0 && pending.length === 0) {
    return (
      <p className="nextpress-media-grid-loading rounded-xl border border-gray-200 bg-white px-3 py-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-white/3 dark:text-gray-400">
        Loading...
      </p>
    );
  }

  if (items.length === 0 && pending.length === 0) {
    return (
      <p className="nextpress-media-grid-empty rounded-xl border border-gray-200 bg-white px-3 py-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-white/3 dark:text-gray-400">
        {emptyMessage}
      </p>
    );
  }

  return (
    <ul className="nextpress-media-grid grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
      {pending.map((tile) => (
        <PendingTileView
          key={tile.tempId}
          tile={tile}
          onCancel={onCancel}
          onDismiss={onDismiss}
        />
      ))}

      {items.map((item) => (
        <ItemTileView
          key={item.id}
          item={item}
          selected={selected.has(item.id)}
          selectable={selectable}
          onOpen={onOpen}
          onToggle={onToggle}
        />
      ))}
    </ul>
  );
}
