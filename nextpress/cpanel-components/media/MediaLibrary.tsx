"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { MediaListItem } from "NextPress/db/queries/media";
import type { TableQuery, TableResult } from "../table/types";
import TablePager from "../table/TablePager";
import { DelayedInput } from "../table/TableFilters";
import type { FilterField } from "../table/filterTypes";
import AdminButton, {
  DangerAdminButton,
  PrimaryAdminButton,
} from "../AdminButton";
import { allowedTypeList } from "NextPress/media/uploadPolicy";
import MediaGrid from "./MediaGrid";
import { useMediaEvents } from "./useMediaEvents";
import { useMediaUploadQueue, type RequestUpload } from "./useMediaUploadQueue";
import type { MediaLibraryConfig } from "./types";
import { ErrorAlert } from "NextPress/cpanel-components/AdminAlert";
import { MIN_SEARCH_LENGTH, searchText } from "NextPress/helpers/searchLimits";

const PER_PAGE = 20;

const SEARCH_FIELD: FilterField = {
  key: "search",
  type: "text",
  label: "Search",
  placeholder: `Filename, at least ${MIN_SEARCH_LENGTH} characters`,
  minLength: MIN_SEARCH_LENGTH,
};

export interface MediaLibraryProps {
  config: MediaLibraryConfig;
  initialData?: TableResult<MediaListItem>;
  getData: (query: TableQuery) => Promise<TableResult<MediaListItem>>;
  requestUpload: RequestUpload;
  // Unused while config.hideDelete is set.
  deleteMany?: (ids: number[]) => Promise<void>;
  onOpenDetail?: (id: number) => void;
  onSelectionChange?: (items: MediaListItem[]) => void;
  // Hands the handle below to the host, so it can reach items that live in here.
  provideHandle?: (handle: MediaLibraryHandle) => void;
  // Given together: the host owns selection, and a tile click reports to it
  // instead of changing internal state.
  selectedIds?: ReadonlySet<number>;
  onTileClick?: (id: number, extend: boolean) => void;
}

export interface MediaLibraryHandle {
  // Drops items a host deleted on its own surface. Cheaper and steadier than a
  // refetch: the outcome is already known, and the page does not flicker.
  remove: (ids: number[]) => void;
}

export default function MediaLibrary({
  config,
  initialData,
  getData,
  requestUpload,
  deleteMany,
  onOpenDetail,
  onSelectionChange,
  provideHandle,
  selectedIds,
  onTileClick,
}: MediaLibraryProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Internal state, not the URL: a picker inside a modal has no business
  // writing the host page's query string. The media page opts back in.
  const [localPage, setLocalPage] = useState(1);
  const [localSearch, setLocalSearch] = useState("");

  const page = config.syncUrl
    ? Number(searchParams.get("page") ?? 1)
    : localPage;
  const search = config.syncUrl
    ? searchParams.get("search") ?? ""
    : localSearch;
  // Shorter text stays in the input but does not query.
  const querySearch = searchText(search) ?? "";

  const [result, setResult] = useState(initialData);
  const [loading, setLoading] = useState(initialData === undefined);
  const [error, setError] = useState<string>();
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [deleting, setDeleting] = useState(false);

  const items = useMemo(() => result?.rows ?? [], [result]);
  const total = result?.total ?? 0;

  // The server-rendered page describes the default view alone. The moment the
  // query asks for anything else those items are the wrong items.
  const isInitialQuery = page === 1 && querySearch === "";

  // mediaTypes rides in the filters rather than as its own argument: it is
  // fixed per instance, and this keeps getData's shape the table's.
  const types = config.mediaTypes.join(",");

  const query = useMemo<TableQuery>(() => {
    const filters: Record<string, string> = {};
    if (querySearch) filters.search = querySearch;
    if (types) filters.mimeTypes = types;

    return {
      filters,
      sortKey: "createdAt",
      sortDirection: "desc",
      page,
      perPage: PER_PAGE,
    };
  }, [page, querySearch, types]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(undefined);

    try {
      setResult(await getData(query));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }, [getData, query]);

  const remove = useCallback((ids: number[]) => {
    const gone = new Set(ids);
    setResult((current) => {
      if (!current) return current;
      const kept = current.rows.filter((item) => !gone.has(item.id));
      return {
        rows: kept,
        total: Math.max(0, current.total - (current.rows.length - kept.length)),
      };
    });
  }, []);

  const served = useRef(initialData !== undefined);

  useEffect(() => {
    // Nothing to fetch on the first render: the server already sent this page.
    if (served.current && isInitialQuery) {
      served.current = false;
      return;
    }
    served.current = false;
    void reload();
  }, [reload, isInitialQuery]);

  useEffect(() => {
    provideHandle?.({ remove });
  }, [provideHandle, remove]);

  const queue = useMediaUploadQueue(requestUpload);

  // A finished upload becomes a real tile without a refetch. Page 1 sheds its
  // last item so the pager's arithmetic stays true.
  const onReady = useCallback(
    (uploadId: string, item: MediaListItem) => {
      queue.settle(uploadId);
      setResult((current) => {
        if (!current) return { rows: [item], total: 1 };
        return {
          rows: [item, ...current.rows].slice(0, PER_PAGE),
          total: current.total + 1,
        };
      });
    },
    [queue]
  );

  useMediaEvents({
    tiles: queue.tiles,
    onReady,
    onFailed: queue.fail,
    onTimeout: queue.timeout,
  });

  // A host that owns selection also owns the click: reporting it is all this
  // does, with no range-select guesswork on the host's behalf.
  const controlled = selectedIds !== undefined;
  const active = controlled ? selectedIds : selected;

  const toggleInternal = useCallback(
    (id: number, extend: boolean) => {
      setSelected((current) => {
        const next = new Set(current);

        if (!config.multipleSelect) {
          return next.has(id) ? new Set() : new Set([id]);
        }

        // Shift extends from the last item touched through this one, which is
        // what makes a run of tiles selectable without clicking each.
        if (extend && current.size > 0) {
          const ids = items.map((item) => item.id);
          const anchor = ids.findIndex((candidate) => current.has(candidate));
          const target = ids.indexOf(id);

          if (anchor !== -1 && target !== -1) {
            const [from, to] = anchor < target ? [anchor, target] : [target, anchor];
            for (const candidate of ids.slice(from, to + 1)) next.add(candidate);
            return next;
          }
        }

        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    [config.multipleSelect, items]
  );

  const toggle = controlled ? onTileClick! : toggleInternal;

  const clear = useCallback(() => setSelected(new Set()), []);

  useEffect(() => {
    // The host already knows its own selection; reporting it back would be an
    // echo, not news.
    if (controlled) return;
    onSelectionChange?.(items.filter((item) => selected.has(item.id)));
  }, [controlled, selected, items, onSelectionChange]);

  const removeSelected = useCallback(async () => {
    const ids = [...active];
    if (ids.length === 0 || !deleteMany) return;
    if (!confirm(`Delete ${ids.length} file${ids.length === 1 ? "" : "s"}?`)) return;

    setDeleting(true);
    try {
      await deleteMany(ids);
      remove(ids);
      clear();
    } finally {
      setDeleting(false);
    }
  }, [active, deleteMany, clear, remove]);

  const apply = useCallback(
    (changes: { page?: number; search?: string }) => {
      if (!config.syncUrl) {
        if (changes.page !== undefined) setLocalPage(changes.page);
        if (changes.search !== undefined) {
          setLocalSearch(changes.search);
          setLocalPage(1);
        }
        return;
      }

      const next = new URLSearchParams(searchParams.toString());
      if (changes.search !== undefined) {
        if (changes.search === "") next.delete("search");
        else next.set("search", changes.search);
        next.delete("page");
      }
      if (changes.page !== undefined) {
        if (changes.page === 1) next.delete("page");
        else next.set("page", String(changes.page));
      }

      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [config.syncUrl, searchParams, router, pathname]
  );

  // Dropping is scoped by config: window-level on a full page, the grid alone
  // inside a modal, where a window listener would swallow drops meant for
  // whatever is behind it.
  const container = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [dropping, setDropping] = useState(false);

  // Derived rather than written out, so the picker cannot offer a type the
  // server would then refuse. A configured subset narrows it further.
  const accept = (
    config.mediaTypes.length > 0 ? config.mediaTypes : allowedTypeList()
  ).join(",");

  // The queue object is new on every render; a rerun mid-drag would reset the depth count.
  const enqueue = queue.enqueue;

  useEffect(() => {
    if (config.dropTarget === "none") return;

    const target: EventTarget | null =
      config.dropTarget === "window" ? window : container.current;
    if (!target) return;

    // Nested elements fire dragenter/dragleave as the pointer crosses them, so
    // the overlay is driven by a depth count rather than the last event.
    let depth = 0;

    const carriesFiles = (event: DragEvent) =>
      event.dataTransfer?.types.includes("Files") ?? false;

    const onDragEnter = (event: Event) => {
      if (!carriesFiles(event as DragEvent)) return;
      depth += 1;
      setDropping(true);
    };

    const onDragOver = (event: Event) => {
      // Without this the browser navigates to the file instead of dropping.
      if (carriesFiles(event as DragEvent)) event.preventDefault();
    };

    const onDragLeave = (event: Event) => {
      if (!carriesFiles(event as DragEvent)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDropping(false);
    };

    const onDrop = (event: Event) => {
      const drag = event as DragEvent;
      if (!carriesFiles(drag)) return;
      event.preventDefault();
      // Container scope must not let the drop reach a listener behind it.
      if (config.dropTarget === "container") event.stopPropagation();
      depth = 0;
      setDropping(false);

      const files = [...(drag.dataTransfer?.files ?? [])].filter(
        (file) =>
          config.mediaTypes.length === 0 || config.mediaTypes.includes(file.type)
      );
      enqueue(files);
    };

    target.addEventListener("dragenter", onDragEnter);
    target.addEventListener("dragover", onDragOver);
    target.addEventListener("dragleave", onDragLeave);
    target.addEventListener("drop", onDrop);

    return () => {
      target.removeEventListener("dragenter", onDragEnter);
      target.removeEventListener("dragover", onDragOver);
      target.removeEventListener("dragleave", onDragLeave);
      target.removeEventListener("drop", onDrop);
    };
  }, [config.dropTarget, config.mediaTypes, enqueue]);

  const count = active.size;

  return (
    <div ref={container} className="nextpress-media-library space-y-4">
      {dropping && (
        <div className="nextpress-media-dropzone pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-brand-500/10 p-8 backdrop-blur-[1px]">
          <p className="rounded-lg border-2 border-dashed border-brand-500 bg-white px-8 py-6 text-sm font-medium text-brand-500 shadow-lg dark:bg-gray-950 dark:text-brand-400">
            Drop files to upload
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <DelayedInput
            field={SEARCH_FIELD}
            value={search}
            onCommit={(text) => apply({ search: text })}
          />

          <input
            ref={picker}
            type="file"
            multiple
            accept={accept}
            className="hidden"
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              // Cleared immediately so picking the same file again still fires.
              event.target.value = "";
              queue.enqueue(files);
            }}
          />

          {/* Never disabled: adding files while others are in flight is the
              point, and the queue absorbs them. */}
          <PrimaryAdminButton onClick={() => picker.current?.click()}>
            Upload
          </PrimaryAdminButton>
        </div>

        {count > 0 && (
          <div className="nextpress-media-selection flex items-center gap-2 text-sm">
            <span className="text-gray-600 dark:text-gray-400">
              {count} selected
            </span>
            {!config.hideDelete && (
              <DangerAdminButton
                size="sm"
                disabled={deleting}
                onClick={() => void removeSelected()}
              >
                {deleting ? "Deleting..." : `Delete ${count}`}
              </DangerAdminButton>
            )}
            <AdminButton size="sm" onClick={clear}>
              Clear
            </AdminButton>
          </div>
        )}
      </div>

      {error && (
        <ErrorAlert className="nextpress-media-error">{error}</ErrorAlert>
      )}

      <MediaGrid
        items={items}
        pending={queue.tiles}
        selected={active}
        selectable
        loading={loading}
        emptyMessage="No media uploaded yet."
        // With no detail view, as in a picker, a click selects.
        onOpen={(id) => (onOpenDetail ? onOpenDetail(id) : toggle(id, false))}
        onToggle={toggle}
        onCancel={queue.cancel}
        onDismiss={queue.dismiss}
      />

      <TablePager
        page={page}
        perPage={PER_PAGE}
        total={total}
        onPage={(next) => apply({ page: next })}
      />
    </div>
  );
}

