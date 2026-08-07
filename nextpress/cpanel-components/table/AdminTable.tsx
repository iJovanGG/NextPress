"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { AdminTableConfig, SortDirection, TableResult } from "./types";
import TableFilters from "./TableFilters";
import TablePager from "./TablePager";
import TableBulkBar from "./TableBulkBar";
import { ErrorAlert } from "NextPress/cpanel-components/AdminAlert";

const DEFAULT_PER_PAGE = 20;
const NO_KEYS: ReadonlySet<string> = new Set();

// State lives in the URL, not in this component: a filtered, sorted, paged view
// is then linkable and survives the back button.
export default function AdminTable<Row = Record<string, unknown>>({
  config,
  initialData,
}: {
  config: AdminTableConfig<Row>;
  // The first page, fetched on the server so the table has rows in its initial
  // HTML instead of flashing "Loading...". Used only while the URL still
  // describes the query it was fetched for -- see initialQueryKey below.
  initialData?: TableResult<Row>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  const perPage = config.perPage ?? DEFAULT_PER_PAGE;
  const columns = config.columns();

  const query = useMemo(() => {
    const filters: Record<string, string> = {};
    for (const field of config.filters ?? []) {
      const value = searchParams.get(field.key);
      if (value !== null && value !== "") filters[field.key] = value;
    }
    return {
      filters,
      sortKey: searchParams.get("sort") ?? config.defaultSortKey,
      sortDirection: (searchParams.get("dir") as SortDirection | null)
        ?? config.defaultSortDirection
        ?? "asc",
      page: Number(searchParams.get("page") ?? 1),
      perPage,
    };
    // searchParams is a new object per navigation; its string form is the value.
  }, [searchParams, config, perPage]);

  // Server-fetched rows describe the unfiltered first page. The moment the URL
  // asks for anything else -- a filter, a sort, page 2 -- they are the wrong
  // rows, so they are dropped and the client fetches. Comparing the query
  // rather than a "used it once" flag also covers the back button returning to
  // the default view.
  const isInitialQuery =
    initialData !== undefined &&
    Object.keys(query.filters).length === 0 &&
    query.page === 1 &&
    query.sortKey === config.defaultSortKey &&
    query.sortDirection === (config.defaultSortDirection ?? "asc");

  const [result, setResult] = useState<TableResult<Row> | undefined>(
    isInitialQuery ? initialData : undefined
  );
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(!isInitialQuery);
  const [selection, setSelection] = useState<{ queryKey: string; keys: ReadonlySet<string> }>({
    queryKey: "",
    keys: NO_KEYS,
  });
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Nothing to fetch: the server already sent exactly this page.
    if (isInitialQuery) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs state to the server page.
      setResult(initialData);
      setError(undefined);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(undefined);

    config
      .getData(query)
      .then((data) => {
        if (!cancelled) setResult(data);
      })
      .catch((cause: unknown) => {
        // Kept in state rather than thrown: a failed fetch should not blank the
        // whole admin page, and the filter bar must stay usable to retry.
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [config, query, isInitialQuery, initialData]);

  // Every control writes here; nothing else mutates table state.
  function apply(changes: Record<string, string | undefined>) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === "") next.delete(key);
      else next.set(key, value);
    }
    startTransition(() => {
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    });
  }

  function toggleSort(key: string) {
    const same = query.sortKey === key;
    const dir = same && query.sortDirection === "asc" ? "desc" : "asc";
    apply({ sort: key, dir, page: undefined });
  }

  const rows = result?.rows ?? [];
  const total = result?.total ?? 0;
  const rowKey = config.rowKey ?? ((row: Row) => String((row as { id?: unknown }).id));
  const keyOf = (row: Row) => String(rowKey(row));

  // Tied to the query, so a change of filter, sort or page drops the selection.
  const queryKey = searchParams.toString();
  const selectedKeys = selection.queryKey === queryKey ? selection.keys : NO_KEYS;
  const bulkMethods = config.bulkMethods?.(query.filters) ?? [];
  const hasBulk = bulkMethods.length > 0;
  const isSelectable = (row: Row) => config.isSelectable?.(row) ?? true;
  const selectableRows = rows.filter(isSelectable);
  const selectedRows = rows.filter((row) => selectedKeys.has(keyOf(row)));
  const allSelected = selectableRows.length > 0 && selectableRows.every((row) => selectedKeys.has(keyOf(row)));
  // A choice from another filter's list is not offered here.
  const chosen = bulkMethods.some((bulk) => bulk.label === choice) ? choice : "";
  const columnCount = columns.length + (hasBulk ? 1 : 0);

  function select(keys: Set<string>) {
    setSelection({ queryKey, keys });
  }

  function toggleRow(row: Row) {
    const keys = new Set(selectedKeys);
    const key = keyOf(row);
    if (keys.has(key)) keys.delete(key);
    else keys.add(key);
    select(keys);
  }

  function toggleAll() {
    if (allSelected) select(new Set());
    else select(new Set(selectableRows.map(keyOf)));
  }

  async function executeBulk() {
    const bulk = bulkMethods.find((candidate) => candidate.label === chosen);
    if (!bulk) return;

    setBusy(true);
    try {
      const done = await bulk.method(selectedRows);
      if (done) select(new Set());
    } finally {
      setBusy(false);
    }
  }

  const bulkBar = hasBulk && (
    <TableBulkBar
      count={selectedRows.length}
      labels={bulkMethods.map((bulk) => bulk.label)}
      chosen={chosen}
      busy={busy}
      onChoose={setChoice}
      onExecute={() => void executeBulk()}
    />
  );

  return (
    <div className="nextpress-table-wrap space-y-4">
      {config.filters && config.filters.length > 0 && (
        <TableFilters
          fields={config.filters}
          values={query.filters}
          onChange={(key, value) => apply({ [key]: value, page: undefined })}
        />
      )}

      {error && (
        <ErrorAlert className="nextpress-table-error">{error}</ErrorAlert>
      )}

      <div className="nextpress-table-scroll overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/5 dark:bg-white/3">
        <table className="nextpress-table w-full text-left text-theme-sm text-gray-700 dark:text-gray-300">
          <thead className="nextpress-table-head border-b border-gray-100 dark:border-white/5">
            <tr>
              {hasBulk && (
                <th className="nextpress-table-th nextpress-table-th--select w-px px-5 py-3">
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    checked={allSelected}
                    disabled={busy || selectableRows.length === 0}
                    onChange={toggleAll}
                  />
                </th>
              )}
              {columns.map((column) => (
                <th
                  key={column.key}
                  className={`nextpress-table-th nextpress-table-th--${column.key} px-5 py-3 text-theme-xs font-medium text-gray-500 dark:text-gray-400`}
                >
                  {column.sortable ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(column.key)}
                      className="flex items-center gap-1 hover:text-gray-700 dark:hover:text-gray-200"
                    >
                      {column.label}
                      {query.sortKey === column.key && (
                        <span aria-hidden>
                          {query.sortDirection === "asc" ? "\u2191" : "\u2193"}
                        </span>
                      )}
                    </button>
                  ) : (
                    column.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 && (
              <tr>
                <td colSpan={columnCount} className="nextpress-table-loading px-5 py-8 text-center text-gray-500 dark:text-gray-400">
                  Loading...
                </td>
              </tr>
            )}
            {!loading && rows.length === 0 && !error && (
              <tr>
                <td colSpan={columnCount} className="nextpress-table-empty px-5 py-8 text-center text-gray-500 dark:text-gray-400">
                  {config.emptyMessage ?? "Nothing found."}
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                className={`nextpress-table-row border-b border-gray-100 last:border-0 dark:border-white/5 ${config.rowClassName?.(row) ?? ""}`}
              >
                {hasBulk && (
                  <td className="nextpress-table-td nextpress-table-td--select px-5 py-3.5 align-top">
                    <RowCheckbox
                      checked={selectedKeys.has(keyOf(row))}
                      selectable={isSelectable(row)}
                      busy={busy}
                      title={config.unselectableTitle?.(row)}
                      onToggle={() => toggleRow(row)}
                    />
                  </td>
                )}
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={`nextpress-table-td nextpress-table-td--${column.key} px-5 py-3.5 align-top`}
                  >
                    {column.render
                      ? column.render(row)
                      : String((row as Record<string, unknown>)[column.key] ?? "")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {bulkBar}

      <TablePager
        page={query.page}
        perPage={perPage}
        total={total}
        onPage={(page) => apply({ page: page === 1 ? undefined : String(page) })}
      />
    </div>
  );
}

// The title is the reason a row cannot be selected, so a selectable row shows none.
function RowCheckbox({
  checked,
  selectable,
  busy,
  title,
  onToggle,
}: {
  checked: boolean;
  selectable: boolean;
  busy: boolean;
  title?: string;
  onToggle: () => void;
}) {
  return (
    <input
      type="checkbox"
      aria-label="Select row"
      checked={checked}
      disabled={busy || !selectable}
      title={selectable ? undefined : title}
      onChange={onToggle}
    />
  );
}
