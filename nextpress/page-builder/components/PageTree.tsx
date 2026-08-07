"use client";

import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useDndMonitor, useDraggable, useDroppable } from "@dnd-kit/core";
import SvgIcon from "NextPress/cpanel-components/SvgIcon";
import { ChevronDownIcon, CloseIcon, CollapseAllIcon, EyeOffIcon, GearIcon, OmittedIcon } from "NextPress/cpanel-components/icons";
import { useDismiss } from "NextPress/cpanel-components/useDismiss";
import type { CanvasNode } from "NextPress/documents/tree";
import { regionName } from "NextPress/documents/regions";
import type { StyleMap } from "NextPress/documents/styleMap";
import type { CanvasFilterContext } from "NextPress/filters/filterContext";
import { filterOutcome, isOmitted } from "NextPress/filters/filterOutcome";
import { nodeClass } from "NextPress/page-builder/element-settings/pageCss";
import type { SettingsValues } from "NextPress/page-builder/element-settings/settingsTypes";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import { dragPointer, type DropTarget, type ElementDrag } from "../canvas/dragTypes";
import { ancestorKeys, dropZone, outermostOmitted, visibleRows, type DropZone, type TreeRow } from "../canvas/pageTreeRows";
import { useElementSize } from "../hooks/useElementSize";
import { viewportById, VIEWPORTS } from "../viewports";
import { ViewportIconFor } from "./ViewportMenu";
import { elementMenuItems, type ElementMenuSource } from "./pageElementMenu";

const WIDTH = 280;
// The space between the window and the edges of the canvas.
const GAP = 8;

interface Place {
  left: number;
  top: number;
}

// The area the window may use: the canvas, or the browser window without one.
function areaOf(anchor: RefObject<HTMLElement | null>) {
  const rect = anchor.current?.getBoundingClientRect();
  if (!rect || rect.width === 0 || rect.height === 0) return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  return rect;
}

// Keeps the whole window inside the canvas area, and so inside the browser window.
function clamped(place: Place, box: HTMLElement, anchor: RefObject<HTMLElement | null>, current?: Place): Place {
  const area = areaOf(anchor);
  const left = Math.min(Math.max(place.left, area.left), Math.max(area.right - box.offsetWidth, area.left));
  const top = Math.min(Math.max(place.top, area.top), Math.max(area.bottom - box.offsetHeight, area.top));
  return current && current.left === left && current.top === top ? current : { left, top };
}

export interface PageTreeProps extends ElementMenuSource {
  open: boolean;
  onClose: () => void;
  // The canvas area: the window starts at its top right and is no taller than it.
  anchor: RefObject<HTMLElement | null>;
  tree: CanvasNode[];
  // Whether the layout is locked: only the regions and their content show.
  locked: boolean;
  styles: StyleMap;
  resolvedStylesFor: (key: string, viewport: string) => SettingsValues;
  viewport: string;
  selectedKey: string | null;
  filterContext: CanvasFilterContext;
  elementById: (id: string) => SerializedPageElement | undefined;
  onSelect: (key: string) => void;
  // The key of the hovered row, or null when the pointer leaves it.
  onHover: (key: string | null) => void;
  onMove: (key: string, parentKey: string | null, index: number) => void;
}

export default function PageTree(props: PageTreeProps) {
  const { open, onClose, anchor, tree, locked, styles, resolvedStylesFor, viewport, selectedKey, filterContext } = props;
  const windowRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place>();
  const size = useElementSize(anchor);
  const maxHeight = size && size.height > 0 ? size.height - 2 * GAP : undefined;
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  // A selection from anywhere opens the way to its row.
  const [seenSelection, setSeenSelection] = useState<string | null>(null);
  if (seenSelection !== selectedKey) {
    setSeenSelection(selectedKey);
    if (selectedKey) setExpanded((current) => new Set([...current, ...ancestorKeys(tree, selectedKey)]));
  }

  const toggle = useCallback((key: string) => {
    setExpanded((current) => {
      const updated = new Set(current);
      if (!updated.delete(key)) updated.add(key);
      return updated;
    });
  }, []);

  // After each render, because the content decides the height. No move returns the same place.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const box = windowRef.current;
    if (!open || !box) return;
    const area = areaOf(anchor);
    const start = { left: area.right - WIDTH - GAP, top: area.top + GAP };
    setPlace((current) => clamped(current ?? start, box, anchor, current));
  });

  useLayoutEffect(() => {
    const onResize = () => {
      const box = windowRef.current;
      if (box) setPlace((current) => current && clamped(current, box, anchor, current));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [anchor]);

  const startMove = (event: React.PointerEvent) => {
    const box = windowRef.current;
    if (!box || !place || (event.target as Element).closest("button")) return;
    const grab = { x: event.clientX - place.left, y: event.clientY - place.top };
    const move = (pointer: PointerEvent) =>
      setPlace((current) => clamped({ left: pointer.clientX - grab.x, top: pointer.clientY - grab.y }, box, anchor, current));
    const stop = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", stop);
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", stop);
  };

  const omittedKeys = useMemo(
    () => outermostOmitted(tree, (node) => node.filter !== undefined && isOmitted(filterOutcome(node.filter, filterContext))),
    [tree, filterContext]
  );
  const rows = useMemo(() => visibleRows(tree, locked, expanded), [tree, locked, expanded]);
  const active = viewportById(viewport) ?? VIEWPORTS[0];

  const hiddenAtViewport = (key: string) => {
    const hideOn = styles.nodes?.[key]?.hideOn;
    return (Array.isArray(hideOn) && hideOn.includes(viewport)) || resolvedStylesFor(key, viewport).visibility === "hidden";
  };

  if (!open) return null;

  return (
    <div
      ref={windowRef}
      role="dialog"
      aria-label="Page Tree"
      style={{ left: place?.left, top: place?.top, width: WIDTH, maxHeight, visibility: place ? undefined : "hidden" }}
      className="fixed z-30 flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark"
    >
      <div
        onPointerDown={startMove}
        className="flex shrink-0 cursor-move touch-none select-none items-center gap-2 border-b border-gray-200 px-3 py-2 text-theme-sm font-semibold text-gray-800 dark:border-gray-800 dark:text-white/90"
      >
        <ViewportIconFor viewport={active} className="size-4 text-gray-500 dark:text-gray-400" />
        <span className="min-w-0 truncate">Page Tree</span>
        <button
          type="button"
          onClick={() => setExpanded(new Set())}
          aria-label="Collapse all"
          title="Collapse all"
          className="flex size-6 cursor-pointer items-center justify-center rounded text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5"
        >
          <CollapseAllIcon className="size-4" />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Page Tree"
          className="ml-auto flex size-6 cursor-pointer items-center justify-center rounded text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5"
        >
          <CloseIcon className="size-4" />
        </button>
      </div>

      <div role="tree" aria-label="Page Tree" className="min-h-0 flex-1 overflow-y-auto py-1">
        {rows.length === 0 ? (
          <p className="px-3 py-4 text-center text-theme-xs text-gray-500 dark:text-gray-400">No elements on this page.</p>
        ) : (
          rows.map((row) => (
            <Row
              key={row.node.key}
              row={row}
              props={props}
              expanded={expanded.has(row.node.key)}
              onToggle={toggle}
              hidden={hiddenAtViewport(row.node.key)}
              hiddenLabel={`Hidden on ${active.label}`}
              omitted={omittedKeys.has(row.node.key)}
            />
          ))
        )}
      </div>
    </div>
  );
}

const MENU_WIDTH = 160;

function Row({
  row,
  props,
  expanded,
  onToggle,
  hidden,
  hiddenLabel,
  omitted,
}: {
  row: TreeRow;
  props: PageTreeProps;
  expanded: boolean;
  onToggle: (key: string) => void;
  hidden: boolean;
  hiddenLabel: string;
  omitted: boolean;
}) {
  const { node, depth, parentKey, index, region } = row;
  const { elementById, selectedKey, placementError } = props;
  const definition = elementById(node.elementId);
  const label = regionName(node) ?? definition?.label ?? node.elementId;
  const selected = node.key === selectedKey;
  const container = definition?.hasChildren ?? false;
  const expandable = node.children.length > 0;

  const [hovered, setHovered] = useState(false);
  const [menu, setMenu] = useState<Place>();
  const [zone, setZone] = useState<DropZone>();
  const gearRoot = useRef<HTMLSpanElement>(null);
  const rowBox = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setMenu(undefined), []);
  useDismiss(menu !== undefined, gearRoot, closeMenu);

  // The place a drop in a zone of this row would give the element.
  const targetFor = (spot: DropZone) => {
    if (spot === "inside") return { parentKey: node.key, index: node.children.length };
    return { parentKey, index: spot === "before" ? index : index + 1 };
  };
  const refused = (spot: DropZone, moved: ElementDrag) => {
    const target = targetFor(spot);
    return placementError(target.parentKey, moved.elementId, moved.key) !== undefined;
  };
  // A region row takes content only; any other row follows its quarters.
  const zoneAt = (y: number): DropZone => {
    if (region) return "inside";
    const rect = rowBox.current?.getBoundingClientRect();
    return rect ? dropZone(y, rect.top, rect.height, container) : "after";
  };

  const dropId = useId();
  const drop = useDroppable({
    id: dropId,
    data: {
      tree: true,
      accepts: (moved) => moved.fromTree === true && (["before", "after", "inside"] as const).some((spot) => !refused(spot, moved)),
    } satisfies DropTarget & { tree: true },
  });

  useDndMonitor({
    onDragMove: (event) => {
      const pointer = dragPointer(event);
      const moved = event.active.data.current as ElementDrag | undefined;
      if (event.over?.id !== dropId || !pointer || !moved?.fromTree) return setZone(undefined);
      const spot = zoneAt(pointer.y);
      setZone(refused(spot, moved) ? undefined : spot);
    },
    onDragEnd: (event) => {
      setZone(undefined);
      const pointer = dragPointer(event);
      const moved = event.active.data.current as ElementDrag | undefined;
      if (event.over?.id !== dropId || !pointer || !moved?.fromTree || !moved.key) return;
      const spot = zoneAt(pointer.y);
      if (refused(spot, moved)) return;
      const target = targetFor(spot);
      props.onMove(moved.key, target.parentKey, target.index);
    },
    onDragCancel: () => setZone(undefined),
  });

  const openMenu = (button: HTMLElement) => {
    const rect = button.getBoundingClientRect();
    setMenu({ left: Math.max(rect.right - MENU_WIDTH, 0), top: rect.bottom + 4 });
  };
  // Built only while the menu is open: the copy may come from another tab.
  const items = menu ? elementMenuItems(node, props) : [];
  const showGear = !region && (hovered || selected || menu !== undefined);

  return (
    <div
      ref={(box) => {
        rowBox.current = box;
        drop.setNodeRef(box);
      }}
      role="treeitem"
      aria-label={label}
      aria-level={depth + 1}
      aria-selected={selected}
      aria-expanded={expandable ? expanded : undefined}
      onClick={() => !region && props.onSelect(node.key)}
      onMouseEnter={() => {
        setHovered(true);
        if (!region) props.onHover(node.key);
      }}
      onMouseLeave={() => {
        setHovered(false);
        if (!region) props.onHover(null);
      }}
      style={{ paddingLeft: 8 + depth * 14 }}
      className={`relative flex h-8 items-center gap-1.5 pr-2 text-theme-sm ${region ? "" : "cursor-pointer"} ${
        selected ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300" : "text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5"
      } ${zone === "inside" ? "outline-2 -outline-offset-2 outline-brand-500" : ""}`}
    >
      {(zone === "before" || zone === "after") && (
        <span
          data-drop-line={zone}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 h-0.5 bg-brand-500 ${zone === "before" ? "top-0" : "bottom-0"}`}
        />
      )}

      <GrabArea node={node} region={region}>
        {definition?.icon && <SvgIcon svg={definition.icon} className="size-4 shrink-0 text-gray-500 dark:text-gray-400" />}
        <span className="min-w-0 truncate">{label}</span>
      </GrabArea>

      {hidden && (
        <span role="img" aria-label={hiddenLabel} title={hiddenLabel} className="shrink-0 text-gray-400">
          <EyeOffIcon className="size-4" />
        </span>
      )}
      {omitted && (
        <span role="img" aria-label="Omitted by its filter" title="Omitted by its filter" className="shrink-0 text-warning-500">
          <OmittedIcon className="size-4" />
        </span>
      )}

      {/* The slot keeps its width, so the gear does not move the label. */}
      {!region && (
        <span ref={gearRoot} className="size-6 shrink-0">
          {showGear && (<>
          <button
            type="button"
            aria-label={`Actions for ${label}`}
            aria-haspopup="menu"
            aria-expanded={menu !== undefined}
            onClick={(event) => {
              event.stopPropagation();
              if (menu) closeMenu();
              else openMenu(event.currentTarget);
            }}
            className="flex size-6 cursor-pointer items-center justify-center rounded text-gray-500 hover:bg-gray-200/70 dark:text-gray-400 dark:hover:bg-white/10"
          >
            <GearIcon className="size-4" />
          </button>

          {menu && (
            // Fixed, so the scroll area of the list does not clip it.
            <ul
              role="menu"
              style={{ left: menu.left, top: menu.top, width: MENU_WIDTH }}
              className="fixed z-40 flex flex-col gap-0.5 rounded-xl border border-gray-200 bg-white p-1.5 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark"
            >
              {items.map((item) => (
                <MenuItem
                  key={item.label}
                  disabled={item.disabledReason !== undefined}
                  title={item.disabledReason}
                  onClick={() => {
                    closeMenu();
                    item.run();
                  }}
                >
                  {item.label}
                </MenuItem>
              ))}
            </ul>
          )}
          </>)}
        </span>
      )}

      {expandable && (
        <button
          type="button"
          aria-label={`${expanded ? "Collapse" : "Expand"} ${label}`}
          onClick={(event) => {
            event.stopPropagation();
            onToggle(node.key);
          }}
          className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-gray-500 hover:bg-gray-200/70 dark:text-gray-400 dark:hover:bg-white/10"
        >
          <ChevronDownIcon className={`size-4 transition-transform ${expanded ? "rotate-180" : "-rotate-90"}`} />
        </button>
      )}
    </div>
  );
}

// The part of the row that starts a drag. The buttons beside it do not.
function GrabArea({ node, region, children }: { node: CanvasNode; region: boolean; children: ReactNode }) {
  const { setNodeRef, attributes, listeners } = useDraggable({
    id: `tree:${node.key}`,
    disabled: region,
    data: {
      elementId: node.elementId,
      key: node.key,
      fromTree: true,
      box: () => {
        const own = nodeClass(node.key);
        return own ? document.querySelector(`.${own}`) : null;
      },
    } satisfies ElementDrag,
  });

  return (
    <span
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      // The row is the treeitem, so the grab area is not a second button.
      role={undefined}
      tabIndex={undefined}
      aria-roledescription={undefined}
      className={`flex min-w-0 flex-1 touch-none items-center gap-1.5 ${region ? "" : "cursor-grab active:cursor-grabbing"}`}
    >
      {children}
    </span>
  );
}

function MenuItem({
  disabled,
  title,
  onClick,
  children,
}: {
  disabled?: boolean;
  title?: string;
  onClick: () => void;
  children: string;
}) {
  return (
    <li>
      <button
        type="button"
        role="menuitem"
        disabled={disabled}
        title={title}
        onClick={(event) => {
          event.stopPropagation();
          onClick();
        }}
        className="flex w-full rounded-lg px-3 py-2 text-left text-theme-sm font-medium text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent dark:text-gray-300 dark:hover:bg-white/5"
      >
        {children}
      </button>
    </li>
  );
}
