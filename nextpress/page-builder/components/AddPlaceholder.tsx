"use client";

import type { MenuPoint } from "./PageElementContextMenu";

const BUTTON =
  "rounded-lg border border-current px-4 py-2.5 text-sm font-medium text-gray-600 hover:text-brand-500 dark:text-gray-400 dark:hover:text-brand-500";

// A click must not reach the region around it, which would select it.
function stop(event: React.MouseEvent, action: () => void) {
  event.stopPropagation();
  action();
}

// The end of a region or of a page root. Builder UI, so a drop does not count it as a child.
export default function AddPlaceholder({
  onAddElement,
  onAddContainer,
  onOpenMenu,
  empty = false,
}: {
  // Nothing is above it, so it is taller: a header that floats over the page must not cover it.
  empty?: boolean;
  onAddElement: () => void;
  onAddContainer?: () => void;
  // Returns false when there is no menu to show, so the browser menu stays.
  onOpenMenu?: (at: MenuPoint) => boolean | void;
}) {
  const openMenu = (event: React.MouseEvent) => {
    if (!onOpenMenu || onOpenMenu({ x: event.clientX, y: event.clientY }) === false) return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div
      data-builder-ui=""
      data-wrapper-placeholder=""
      onContextMenu={openMenu}
      className={`flex w-full justify-center gap-2 ${empty ? "py-28" : "py-3"}`}
    >
      <button type="button" onClick={(event) => stop(event, onAddElement)} className={BUTTON}>
        Add element
      </button>
      {onAddContainer && (
        <button type="button" onClick={(event) => stop(event, onAddContainer)} className={BUTTON}>
          Add container
        </button>
      )}
    </div>
  );
}
