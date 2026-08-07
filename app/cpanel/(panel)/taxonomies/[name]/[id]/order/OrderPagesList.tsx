"use client";

import { useEffect, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import TableFilters from "NextPress/cpanel-components/table/TableFilters";
import TablePager from "NextPress/cpanel-components/table/TablePager";
import type { FilterField, SettingOption } from "NextPress/cpanel-components/table/filterTypes";
import { ErrorAlert } from "NextPress/cpanel-components/AdminAlert";
import { PrimaryAdminButton, SecondaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import { inputClasses } from "NextPress/components/input-controls/types";
import { MIN_SEARCH_LENGTH } from "NextPress/helpers/searchLimits";
import type { OrderPageEntry, OrderPagesResult } from "NextPress/db/queries/termPageOrder";
import { fetchOrderPages, moveTermPagesAction } from "../../actions";
import { DEFAULT_ORDER_PAGE_SIZE, ORDER_PAGE_SIZES } from "../../orderPageSizes";
import type { DropTarget } from "./pendingMoves";
import { dropEntry, releaseEntry, showPlacements, toRuns, type Placement } from "./pendingMoves";
import {
  GhostEntry,
  HeldCard,
  HeldContainer,
  OrderEntry,
  type DragData,
  type DropData,
} from "./OrderEntries";

const HEAD = "px-5 py-3 text-theme-xs font-medium text-gray-500 dark:text-gray-400";

// A page dropped on the lower half of an entry goes after it, on the upper half before it.
function isInLowerHalf(event: DragMoveEvent | DragEndEvent): boolean {
  if (!event.over) return false;

  const pointerY = (event.activatorEvent as PointerEvent).clientY + event.delta.y;
  return pointerY > event.over.rect.top + event.over.rect.height / 2;
}

export default function OrderPagesList({
  taxonomyName,
  termId,
  pageTypes,
  initial,
}: {
  taxonomyName: string;
  termId: number;
  pageTypes: SettingOption[];
  initial: OrderPagesResult;
}) {
  const [filters, setFilters] = useState({ title: "", pageType: "" });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(DEFAULT_ORDER_PAGE_SIZE);
  const [jump, setJump] = useState("");
  const [result, setResult] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();

  // The unsaved moves of every screen. They survive a change of screen or filter.
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [held, setHeld] = useState<OrderPageEntry[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState<OrderPageEntry | undefined>();
  // The entry the dragged page is over, and the side of it where the page will land.
  const [dropMark, setDropMark] = useState<{ pageTermId: number; mark: "before" | "after" } | undefined>();

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const dirty = placements.length > 0;
  const screen = { entries: result.entries, aboveId: result.above?.pageTermId ?? null };
  const movedIds = new Set(placements.map((placement) => placement.entry.pageTermId));
  // A held page that was dropped into the list is back in the list until Save or Discard.
  const waiting = held.filter((entry) => !movedIds.has(entry.pageTermId));
  const shown = showPlacements(screen, placements, new Set(waiting.map((entry) => entry.pageTermId)));

  const fields: FilterField[] = [
    { key: "title", type: "text", label: "Title", placeholder: "Search by title", minLength: MIN_SEARCH_LENGTH },
    { key: "pageType", type: "select", label: "Page type", options: pageTypes },
  ];

  // The server rendered the first screen, so the first view needs no fetch.
  // After a Save that copy is out of date.
  const useServerCopy =
    filters.title === "" &&
    filters.pageType === "" &&
    page === 1 &&
    perPage === DEFAULT_ORDER_PAGE_SIZE &&
    reloadKey === 0;

  useEffect(() => {
    if (useServerCopy) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs state to the server page.
      setResult(initial);
      setError(undefined);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(undefined);

    fetchOrderPages(taxonomyName, termId, {
      title: filters.title,
      pageType: filters.pageType || undefined,
      page,
      perPage,
    })
      .then((data) => {
        if (!cancelled) setResult(data);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [taxonomyName, termId, filters, page, perPage, reloadKey, useServerCopy, initial]);

  // The browser asks before it drops unsaved moves.
  useEffect(() => {
    if (!dirty) return;

    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);

  const pageCount = Math.max(1, Math.ceil(result.total / perPage));

  function typeLabel(type: string): string {
    return pageTypes.find((option) => option.value === type)?.label ?? type;
  }

  function goTo(text: string) {
    const target = Math.min(pageCount, Math.max(1, Math.floor(Number(text))));
    if (Number.isFinite(target)) setPage(target);
    setJump("");
  }

  async function save() {
    setSaving(true);
    const outcome = await moveTermPagesAction(taxonomyName, termId, toRuns(placements))
      .catch(() => ({ ok: false as const, error: "The order was not saved. Try again." }))
      .finally(() => setSaving(false));

    if (!outcome.ok) {
      setError(outcome.error);
      return;
    }
    setError(undefined);
    setHeld(waiting);
    setPlacements([]);
    setReloadKey((key) => key + 1);
  }

  function discard() {
    setPlacements([]);
    setError(undefined);
  }

  function hold(entry: OrderPageEntry) {
    setHeld((current) => (current.some((item) => item.pageTermId === entry.pageTermId) ? current : [...current, entry]));
    if (movedIds.has(entry.pageTermId)) {
      setPlacements(releaseEntry(screen, placements, shown, entry.pageTermId));
    }
  }

  function place(data: DragData, target: DropTarget, after: boolean) {
    const id = data.entry.pageTermId;
    const updated = dropEntry(screen, placements, shown, data.entry, target, after);

    // Back at its own place: nothing to write, and a held page is simply released.
    if (!updated) {
      if (data.from === "held") setHeld(held.filter((entry) => entry.pageTermId !== id));
      return;
    }
    setPlacements(updated);
  }

  function onDragMove(event: DragMoveEvent) {
    const data = event.active.data.current as DragData | undefined;
    const over = event.over?.data.current as DropData | undefined;
    const target = over && "target" in over ? over.target : undefined;
    if (!data || !target || target.pageTermId === data.entry.pageTermId) {
      setDropMark(undefined);
      return;
    }

    setDropMark({ pageTermId: target.pageTermId, mark: isInLowerHalf(event) ? "after" : "before" });
  }

  function onDragEnd(event: DragEndEvent) {
    setDragging(undefined);
    setDropMark(undefined);
    const data = event.active.data.current as DragData | undefined;
    const over = event.over?.data.current as DropData | undefined;
    if (!data || !over) return;

    if ("container" in over) {
      if (data.from === "list") hold(data.entry);
      return;
    }
    place(data, over.target, isInLowerHalf(event));
  }

  return (
    <DndContext
      id="order-pages"
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={(event: DragStartEvent) => setDragging((event.active.data.current as DragData).entry)}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setDragging(undefined);
        setDropMark(undefined);
      }}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <TableFilters
            fields={fields}
            values={filters}
            onChange={(key, value) => {
              setFilters((current) => ({ ...current, [key]: value ?? "" }));
              setPage(1);
            }}
          />
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-gray-700 dark:text-gray-400">Per page</span>
            <select
              value={perPage}
              onChange={(event) => {
                setPerPage(Number(event.target.value));
                setPage(1);
              }}
              className={inputClasses("regular")}
            >
              {ORDER_PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-gray-700 dark:text-gray-400">Go to page</span>
            <input
              type="number"
              min={1}
              max={pageCount}
              value={jump}
              placeholder={`${page}`}
              onChange={(event) => setJump(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && jump !== "") goTo(jump);
              }}
              className={`${inputClasses("regular")} w-28`}
            />
          </label>
        </div>

        {error && <ErrorAlert>{error}</ErrorAlert>}

        <div className={`flex flex-col gap-4 lg:flex-row lg:items-start ${loading || saving ? "pointer-events-none" : ""}`}>
          <div className="min-w-0 flex-1 space-y-4">
            <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/5 dark:bg-white/3">
              <table className="w-full text-left text-theme-sm text-gray-700 dark:text-gray-300">
                <thead className="border-b border-gray-100 dark:border-white/5">
                  <tr>
                    <th className="w-10 px-5 py-3" />
                    <th className={HEAD}>Title</th>
                    <th className={HEAD}>Page type</th>
                    <th className={HEAD}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && shown.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-5 py-8 text-center text-gray-500 dark:text-gray-400">
                        Loading...
                      </td>
                    </tr>
                  )}
                  {!loading && shown.length === 0 && !error && (
                    <tr>
                      <td colSpan={4} className="px-5 py-8 text-center text-gray-500 dark:text-gray-400">
                        No pages.
                      </td>
                    </tr>
                  )}
                  {shown.map((item) =>
                    item.ghost ? (
                      <GhostEntry key={item.pageTermId} item={item} typeLabel={typeLabel(item.pageType)} />
                    ) : (
                      <OrderEntry
                        key={item.pageTermId}
                        item={item}
                        typeLabel={typeLabel(item.pageType)}
                        mark={dropMark?.pageTermId === item.pageTermId ? dropMark.mark : undefined}
                      />
                    )
                  )}
                </tbody>
              </table>
            </div>

            <TablePager page={page} perPage={perPage} total={result.total} onPage={setPage} />
          </div>

          <div className="flex flex-col gap-4 lg:w-72">
            {dirty && (
              <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3 text-sm text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300">
                <span>You have unsaved changes.</span>
                <span className="flex flex-wrap gap-2">
                  <PrimaryAdminButton size="sm" disabled={saving} onClick={save}>
                    Save
                  </PrimaryAdminButton>
                  <SecondaryAdminButton size="sm" disabled={saving} onClick={discard}>
                    Discard
                  </SecondaryAdminButton>
                </span>
              </div>
            )}
            <HeldContainer>
              {waiting.length === 0 && (
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Drag a page here to carry it to another screen.
                </p>
              )}
              {waiting.map((entry) => (
                <HeldCard
                  key={entry.pageTermId}
                  entry={entry}
                  onClear={() => setHeld(held.filter((item) => item.pageTermId !== entry.pageTermId))}
                />
              ))}
            </HeldContainer>
          </div>
        </div>
      </div>

      <DragOverlay dropAnimation={null}>
        {dragging && (
          <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm shadow-theme-xs dark:border-gray-800 dark:bg-gray-900">
            {dragging.title}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
