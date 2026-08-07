"use client";

import type { ReactNode } from "react";
import BuilderChrome from "./BuilderChrome";
import OmittedOverlay from "./OmittedOverlay";
import type { NodeFilter } from "NextPress/filters/filterModule";
import type { ElementDrag } from "../canvas/dragTypes";
import { captureLinkAuxClick, captureLinkClick, contextMenuHandler } from "../hooks/useShellBehavior";
import type { MenuPoint } from "./PageElementContextMenu";

// Wraps every element on the canvas with editing chrome -- selection outline,
// label, and deletion -- so the elements themselves stay free of builder code.
// Selection is owned by BuilderManager so only one element is ever selected.
export default function BuilderShell({
  elementId,
  label,
  selected = false,
  onSelect,
  onOpenMenu,
  move,
  onDuplicate,
  onFilter,
  filter,
  filterError,
  omitted = false,
  onRemove,
  className,
  attributes,
  backgroundVideo,
  children,
}: {
  elementId: string;
  label: string;
  selected?: boolean;
  onSelect?: () => void;
  onOpenMenu?: (at: MenuPoint) => boolean | void;
  move?: ElementDrag;
  onDuplicate?: () => void;
  onFilter?: () => void;
  filter?: NodeFilter;
  filterError?: string;
  omitted?: boolean;
  onRemove?: () => void;
  // For a wrapped element the shell is its outermost box, so the classes that
  // the page CSS targets go here.
  className?: string;
  // The author's CSS ID and custom attributes. Spread first, so the shell's
  // own props win.
  attributes?: Record<string, string | true>;
  backgroundVideo?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div
      {...attributes}
      data-element-id={elementId}
      data-selected={selected ? "" : undefined}
      // Prevents links from working.
      onClickCapture={(event) => captureLinkClick(event, onSelect)}
      onAuxClickCapture={captureLinkAuxClick}
      onContextMenu={contextMenuHandler(onOpenMenu)}
      // Stops a form inside the element before its own onSubmit can post.
      onSubmitCapture={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => {
        event.stopPropagation();
        onSelect?.();
      }}
      // `contents` is deliberately not used: the shell needs a box to position
      // its chrome. A shell that wraps an element has the width of the page CSS
      // (`w-full min-w-0`), so a row shares it by shrinking, as on the page.
      className={`${className ?? "w-full"} relative min-w-0 rounded border ${
        selected
          ? "border-brand-500"
          : "border-transparent hover:border-gray-300 dark:hover:border-gray-700"
      }`}
    >
      {backgroundVideo}
      {selected && (
        <BuilderChrome
          label={label}
          move={move}
          onDuplicate={onDuplicate}
          onFilter={onFilter}
          filter={filter}
          filterError={filterError}
          onRemove={onRemove}
        />
      )}

      {children}

      {omitted && <OmittedOverlay />}
    </div>
  );
}
