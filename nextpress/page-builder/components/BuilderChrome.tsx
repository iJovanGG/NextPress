"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useDraggable } from "@dnd-kit/core";
import type { ElementDrag } from "../canvas/dragTypes";
import type { NodeFilter } from "NextPress/filters/filterModule";

function MoveHandle({ label, move }: { label: string; move: ElementDrag }) {
  const handle = useRef<HTMLSpanElement>(null);
  const { setNodeRef, listeners, attributes } = useDraggable({
    id: `move:${move.key}`,
    data: { ...move, box: () => handle.current?.closest("[data-element-id]") ?? null } satisfies ElementDrag,
  });

  return (
    <span
      ref={(node) => {
        handle.current = node;
        setNodeRef(node);
      }}
      {...attributes}
      {...listeners}
      role="button"
      aria-label={`Move ${label}`}
      onClick={(event) => event.stopPropagation()}
      className="flex size-6 cursor-grab touch-none items-center justify-center rounded hover:bg-brand-600 active:cursor-grabbing"
    >
      <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5 fill-current">
        <path d="M8 1 5.5 3.5h5L8 1zm0 14 2.5-2.5h-5L8 15zM1 8l2.5 2.5v-5L1 8zm14 0-2.5-2.5v5L15 8z" />
      </svg>
    </span>
  );
}

// The nearest box that cuts off what sticks out of it: the scrolling canvas, or a parent
// with hidden overflow.
function clippingParent(element: HTMLElement): HTMLElement | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (getComputedStyle(parent).overflowY !== "visible") return parent;
  }
  return null;
}

// True when the badge fits above the host: the host's top is at least one badge height
// below the top of the box that clips it. Measured in the content, so a scroll changes nothing.
function useBadgeOutside(badge: RefObject<HTMLDivElement | null>): boolean {
  const [outside, setOutside] = useState(false);

  useLayoutEffect(() => {
    const host = badge.current?.parentElement;
    if (!badge.current || !host) return;
    const clip = clippingParent(host);
    if (!clip) return setOutside(true);
    const space = host.getBoundingClientRect().top - clip.getBoundingClientRect().top + clip.scrollTop;
    setOutside(space >= badge.current.offsetHeight);
  }, [badge]);

  return outside;
}

// The selection badge: label, move handle, delete. Rendered by BuilderShell for
// wrapped elements and by useShellBehavior for structural ones, so both look and
// behave identically. Absolutely positioned -- its host must be `relative`.
export default function BuilderChrome({
  label,
  move,
  onAddContainer,
  onDuplicate,
  onFilter,
  filter,
  filterError,
  onRemove,
}: {
  label: string;
  move?: ElementDrag;
  onAddContainer?: () => void;
  onDuplicate?: () => void;
  onFilter?: () => void;
  filter?: NodeFilter;
  filterError?: string;
  onRemove?: () => void;
}) {
  const filterText = filter && `${filter.mode === "include" ? "Include" : "Omit"} if: ${filter.expression}`;
  const filterLine = filterError ? `${filterText} (${filterError})` : filterText;
  const filterTitle = filterError ? `${filterText}\n${filterError}` : filterText;

  const badge = useRef<HTMLDivElement>(null);
  const outside = useBadgeOutside(badge);

  // Sits on the element's top border. Where that would be cut off, at the top of the canvas
  // or of a parent that clips, it sits inside the top-left corner. The filter line hangs below
  // the bottom border, which is 1px.
  return (
    <>
      <div
        ref={badge}
        data-builder-ui=""
        className={`absolute z-10 flex items-center gap-0.5 overflow-hidden bg-brand-500 px-1 py-1 text-xs leading-5 text-white shadow-sm ${
          outside ? "-left-px bottom-full rounded-t-lg" : "left-0 top-0 rounded-br-lg"
        }`}
      >
        <span className="px-1.5 font-medium">{label}</span>

        {move && <MoveHandle label={label} move={move} />}

        {onAddContainer && (
          <button
            type="button"
            aria-label="Add a container inside"
            title="Add a container inside"
            onClick={(event) => {
              event.stopPropagation();
              onAddContainer();
            }}
            className="flex size-6 items-center justify-center rounded hover:bg-brand-600"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5 fill-current">
              <path d="M7 2h2v5h5v2H9v5H7V9H2V7h5z" />
            </svg>
          </button>
        )}

        {onDuplicate && (
          <button
            type="button"
            aria-label={`Duplicate ${label}`}
            onClick={(event) => {
              event.stopPropagation();
              onDuplicate();
            }}
            className="flex size-6 items-center justify-center rounded hover:bg-brand-600"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5 fill-current">
              <path d="M10 1H2v10h2V3h6V1zm4 3H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1zm-1 9H7V6h6v7z" />
            </svg>
          </button>
        )}

        {onFilter && (
          <button
            type="button"
            aria-label={`Filter ${label}`}
            title="Filter"
            data-filtered={filter ? "" : undefined}
            onClick={(event) => {
              event.stopPropagation();
              onFilter();
            }}
            className="flex size-6 items-center justify-center rounded hover:bg-brand-600 data-[filtered]:bg-brand-100 data-[filtered]:text-brand-600"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5 fill-current">
              <path d="M1 2h14l-5.5 6.5V14l-3-1.5V8.5L1 2z" />
            </svg>
          </button>
        )}

        {onRemove && (
          <button
            type="button"
            aria-label={`Remove ${label}`}
            onClick={(event) => {
              event.stopPropagation();
              onRemove();
            }}
            className="flex size-6 items-center justify-center rounded hover:bg-brand-600"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5 fill-current">
              <path d="M4.7 3.3 8 6.6l3.3-3.3 1.4 1.4L9.4 8l3.3 3.3-1.4 1.4L8 9.4l-3.3 3.3-1.4-1.4L6.6 8 3.3 4.7z" />
            </svg>
          </button>
        )}
      </div>

      {filterText && (
        <div
          data-builder-ui=""
          title={filterTitle}
          className={`absolute left-0 top-full z-10 translate-y-px max-w-[min(100%,28rem)] truncate rounded-br bg-brand-50 px-2 py-0.5 font-mono text-xs ${
            filterError ? "text-error-600" : "text-brand-700"
          }`}
        >
          {filterLine}
        </div>
      )}
    </>
  );
}
