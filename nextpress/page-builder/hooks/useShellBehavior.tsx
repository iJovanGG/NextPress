"use client";

import type { CSSProperties, ReactNode } from "react";
import BuilderChrome from "../components/BuilderChrome";
import type { MenuPoint } from "../components/PageElementContextMenu";
import { TEXT_FIELD } from "./keyEvents";
import OmittedOverlay from "../components/OmittedOverlay";
import type { ElementDrag } from "../canvas/dragTypes";
import type { NodeFilter } from "NextPress/filters/filterModule";

// What the canvas hands a structural element so it can be its own shell. Every
// builder element is called with these; a structural one spreads `rootProps`
// onto its own root box and renders `chrome` inside it, while a plain element
// ignores them and gets wrapped in a BuilderShell instead.
export interface ShellBehavior {
  elementId?: string;
  label?: string;
  selected?: boolean;
  onSelect?: () => void;
  // Returns false when there is no menu to show, so the browser menu stays.
  onOpenMenu?: (at: MenuPoint) => boolean | void;
  move?: ElementDrag;
  // Given to containers only: adds an empty container at the end of this one.
  onAddContainer?: () => void;
  onDuplicate?: () => void;
  onFilter?: () => void;
  filter?: NodeFilter;
  filterError?: string;
  omitted?: boolean;
  onRemove?: () => void;
  // The element's type and node classes, which the page CSS targets.
  className?: string;
  // The author's CSS ID and custom attributes.
  attributes?: Record<string, string | true>;
  // Goes first in the root box, with the chrome.
  backgroundVideo?: ReactNode;
}

export interface ShellRootProps {
  "data-element-id"?: string;
  "data-selected"?: string;
  onClickCapture?: (event: React.MouseEvent) => void;
  onAuxClickCapture?: (event: React.MouseEvent) => void;
  onContextMenu?: (event: React.MouseEvent) => void;
  onSubmitCapture?: (event: React.FormEvent) => void;
  onClick?: (event: React.MouseEvent) => void;
  className?: string;
  style?: CSSProperties;
}

export interface ShellParts {
  // The attributes come first, so the builder's own props win.
  rootProps: ShellRootProps & Record<string, unknown>;
  chrome: ReactNode;
  selected: boolean;
}

// A bubble-phase handler runs after next/link has already routed, so link clicks
// are caught on the way down. Only the innermost shell around the target selects.
export function captureLinkClick(event: React.MouseEvent, onSelect: (() => void) | undefined): void {
  const target = event.target as HTMLElement;
  if (!target.closest("a")) return;
  event.preventDefault();
  // The chrome of a link container is inside its link, and its buttons handle their own clicks.
  if (target.closest("[data-builder-ui]")) return;
  if (target.closest("[data-element-id]") !== event.currentTarget) return;
  event.stopPropagation();
  onSelect?.();
}

// A right click opens the menu of the innermost element. The browser menu stays
// on a text field and on the builder's own boxes, such as the chrome badge, and
// when `open` returns false because it has no menu to show. A placeholder box
// is not one of them: it sits on the element, such as the drop text of an empty container.
const OWN_BOX = "[data-builder-ui]:not([data-wrapper-placeholder])";

export function contextMenuHandler(open: ((at: MenuPoint) => boolean | void) | undefined) {
  return (event: React.MouseEvent) => {
    if (!open) return;
    if ((event.target as HTMLElement).closest(`${TEXT_FIELD}, ${OWN_BOX}`)) return;
    if (open({ x: event.clientX, y: event.clientY }) === false) return;
    event.preventDefault();
    event.stopPropagation();
  };
}

export function captureLinkAuxClick(event: React.MouseEvent): void {
  if ((event.target as HTMLElement).closest("a")) {
    event.preventDefault();
    event.stopPropagation();
  }
}

// Gives an element the selection/drag behaviour BuilderShell would otherwise
// have supplied from outside. Written once here so Section/Row/Column do not
// each reimplement it.
export function useShellBehavior({
  elementId,
  label,
  selected = false,
  onSelect,
  onOpenMenu,
  move,
  onAddContainer,
  onDuplicate,
  onFilter,
  filter,
  filterError,
  omitted = false,
  onRemove,
  className,
  attributes,
  backgroundVideo,
  style,
}: ShellBehavior & {
  style?: CSSProperties;
}): ShellParts {
  // Outside the builder these are all undefined -- the element then renders as
  // a plain box with no chrome and no handlers.
  const active = onSelect !== undefined || onRemove !== undefined;

  if (!active) {
    // A locked element may still have a menu, such as a region that takes a paste.
    const menu = onOpenMenu && { onContextMenu: contextMenuHandler(onOpenMenu) };
    return { rootProps: { ...attributes, className, style, ...menu }, chrome: backgroundVideo ?? null, selected: false };
  }

  return {
    selected,
    rootProps: {
      ...attributes,
      "data-element-id": elementId,
      "data-selected": selected ? "" : undefined,
      className,
      style,
      onClickCapture: (event) => captureLinkClick(event, onSelect),
      onAuxClickCapture: captureLinkAuxClick,
      onContextMenu: contextMenuHandler(onOpenMenu),
      // Stops a form inside the element before its own onSubmit can post.
      onSubmitCapture: (event) => {
        event.preventDefault();
        event.stopPropagation();
      },
      onClick: (event) => {
        event.stopPropagation();
        onSelect?.();
      },
    },
    chrome: (
      <>
        {backgroundVideo}
        {selected && (
          <BuilderChrome
            label={label ?? elementId ?? ""}
            move={move}
            onAddContainer={onAddContainer}
            onDuplicate={onDuplicate}
            onFilter={onFilter}
            filter={filter}
            filterError={filterError}
            onRemove={onRemove}
          />
        )}
        {omitted && <OmittedOverlay />}
      </>
    ),
  };
}
