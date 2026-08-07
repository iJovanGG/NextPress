"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import AdminTable from "NextPress/cpanel-components/table/AdminTable";
import type {
  AdminTableConfig,
  TableResult,
} from "NextPress/cpanel-components/table/types";
import PageStatusBadge from "NextPress/cpanel-components/PageStatusBadge";
import { formatDateTime } from "NextPress/helpers/format";
import { MIN_SEARCH_LENGTH } from "NextPress/helpers/searchLimits";
import type { PageTableRow } from "./pageList";
import { fetchPages } from "./actions";
import { draftPages, purgePages, restorePages, trashPages } from "./deleteActions";
import type { PageActionResult } from "./pageActionTypes";
import { protectedPageMessage, specialPageTrashWarning, specialPageUnpublishWarning } from "NextPress/special-pages/protectedPageMessage";
import ConfirmDialog, { type ConfirmOptions } from "NextPress/cpanel-components/ConfirmDialog";

function idsOf(rows: PageTableRow[]): number[] {
  return rows.map((row) => row.id);
}

// One warning for each selected page that holds a special type.
function specialWarnings(rows: PageTableRow[], warning: (label: string) => string): string[] {
  const labels = rows.map((row) => row.specialLabel).filter((label) => label !== undefined);
  return labels.map(warning);
}

function rowTrashConfirmation(row: PageTableRow): ConfirmOptions {
  return {
    title: "Move this page to the trash?",
    message: `You can restore "${row.title || row.slug}" from the trash.`,
    confirmLabel: "Move to trash",
    warnings: specialWarnings([row], specialPageTrashWarning),
  };
}

function bulkTrashConfirmation(rows: PageTableRow[]): ConfirmOptions {
  return {
    title: `Move ${rows.length} page(s) to the trash?`,
    message: "You can restore them from the trash.",
    confirmLabel: "Move to trash",
    warnings: specialWarnings(rows, specialPageTrashWarning),
  };
}

function bulkDraftConfirmation(rows: PageTableRow[]): ConfirmOptions {
  return {
    title: `Convert ${rows.length} page(s) to draft?`,
    message: "The pages leave the public site and all menus.",
    confirmLabel: "Convert to draft",
    warnings: specialWarnings(rows, specialPageUnpublishWarning),
  };
}

function bulkPurgeConfirmation(rows: PageTableRow[]): ConfirmOptions {
  return {
    title: `Permanently delete ${rows.length} page(s)?`,
    message: "This cannot be undone.",
    confirmLabel: "Delete permanently",
  };
}

export default function PagesTable({
  initialData,
  pageType,
}: {
  initialData: TableResult<PageTableRow>;
  // Which type's list this is. Bound into the fetch rather than exposed as a
  // filter: the screen is the type, so it is not the user's to change.
  pageType: string;
}) {
  // Bumped when an action succeeds, which is what reloads the rows: the table
  // refetches when its config changes, and this is in the config's deps.
  const [nonce, setNonce] = useState(0);
  const [actionError, setActionError] = useState<string | undefined>();
  // The open confirmation and the promise that its buttons settle.
  const [asking, setAsking] = useState<{ options: ConfirmOptions; resolve: (yes: boolean) => void }>();

  const ask = useCallback(
    (options: ConfirmOptions) => new Promise<boolean>((resolve) => setAsking({ options, resolve })),
    []
  );

  const answer = (yes: boolean) => {
    asking?.resolve(yes);
    setAsking(undefined);
  };

  const run = useCallback(async (pending: Promise<PageActionResult>): Promise<boolean> => {
    const result = await pending;
    if (result.ok) {
      setActionError(undefined);
      setNonce((value) => value + 1);
      return true;
    }
    setActionError(result.error);
    return false;
  }, []);

  // False when the user cancels, so the table keeps the selection.
  const confirmThenRun = useCallback(
    async (options: ConfirmOptions, action: () => Promise<PageActionResult>): Promise<boolean> => {
      const yes = await ask(options);
      if (!yes) return false;
      return run(action());
    },
    [ask, run]
  );

  const trashRow = useCallback(
    (row: PageTableRow) => confirmThenRun(rowTrashConfirmation(row), () => trashPages([row.id])),
    [confirmThenRun]
  );

  const restoreRows = useCallback((rows: PageTableRow[]) => run(restorePages(idsOf(rows))), [run]);

  const purgeRows = useCallback(
    (rows: PageTableRow[]) => confirmThenRun(bulkPurgeConfirmation(rows), () => purgePages(idsOf(rows))),
    [confirmThenRun]
  );

  const draftRows = useCallback(
    (rows: PageTableRow[]) => confirmThenRun(bulkDraftConfirmation(rows), () => draftPages(idsOf(rows))),
    [confirmThenRun]
  );

  const trashRows = useCallback(
    (rows: PageTableRow[]) => confirmThenRun(bulkTrashConfirmation(rows), () => trashPages(idsOf(rows))),
    [confirmThenRun]
  );

  // Memoised so the table's fetch effect does not refetch on every render --
  // the config object is one of its dependencies.
  const config = useMemo<AdminTableConfig<PageTableRow>>(
    () => ({
      getData: (query) => fetchPages(pageType, query),
      rowKey: (row) => row.id,
      defaultSortKey: "updatedAt",
      defaultSortDirection: "desc",
      emptyMessage: "No pages match this filter.",
      bulkMethods: (filters) => {
        if (filters.status === "trash") {
          return [
            { label: "Restore", method: restoreRows },
            { label: "Delete permanently", method: purgeRows },
          ];
        }
        if (filters.status === "draft") return [{ label: "Move to trash", method: trashRows }];
        return [
          { label: "Move to trash", method: trashRows },
          { label: "Convert to draft", method: draftRows },
        ];
      },
      isSelectable: (row) => !row.keepsSpecialType,
      unselectableTitle: (row) => protectedPageMessage(row.specialLabel!),

      filters: [
        {
          key: "search",
          type: "text",
          label: "Search",
          placeholder: `Title, at least ${MIN_SEARCH_LENGTH} characters`,
          minLength: MIN_SEARCH_LENGTH,
        },
        {
          key: "status",
          type: "select",
          label: "Status",
          options: [
            { value: "draft", label: "Draft" },
            { value: "published", label: "Published" },
            // Trashed pages are absent from every other view, so this is the
            // only way to reach them.
            { value: "trash", label: "Trash" },
          ],
        },
      ],

      columns: () => [
        {
          key: "title",
          label: "Title",
          render: (row) => (
            <>
              <Link
                href={`/cpanel/page/builder?page=${row.id}`}
                className="font-medium text-brand-500 hover:underline dark:text-brand-400"
              >
                {row.title || "(untitled)"}
              </Link>
              {row.specialLabel && (
                <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-theme-xs font-medium text-brand-500 dark:bg-brand-500/15 dark:text-brand-400">
                  {row.specialLabel}
                </span>
              )}
              <span className="ml-2 text-xs text-gray-500 dark:text-gray-400">/{row.path}</span>
            </>
          ),
        },
        {
          key: "status",
          label: "Status",
          render: (row) => (
            <PageStatusBadge status={row.status} />
          ),
        },
        {
          key: "author",
          label: "Author",
          render: (row) =>
            row.authorName ? (
              // Email as a tooltip rather than a second visible identifier --
              // the column answers "who", and the name is the answer.
              <span title={row.authorEmail ?? undefined}>{row.authorName}</span>
            ) : (
              <span className="text-xs text-gray-500 dark:text-gray-400">&mdash;</span>
            ),
        },
        {
          key: "updatedAt",
          label: "Updated",
          sortable: true,
          render: (row) => formatDateTime(row.updatedAt),
        },
        {
          key: "actions",
          label: "",
          render: (row) => (
            <span className="flex gap-3">
              {row.status !== "trash" && (
                <Link
                  href={`/${row.path}`}
                  className="text-brand-500 hover:underline dark:text-brand-400"
                >
                  View
                </Link>
              )}
              {row.status === "trash" ? (
                <>
                  <button
                    type="button"
                    onClick={() => run(restorePages([row.id]))}
                    className="cursor-pointer text-brand-500 hover:underline dark:text-brand-400"
                  >
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`Permanently delete "${row.title || row.slug}"?`)) {
                        run(purgePages([row.id]));
                      }
                    }}
                    className="cursor-pointer text-error-500 hover:underline dark:text-error-400"
                  >
                    Delete
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={row.keepsSpecialType}
                  title={row.keepsSpecialType ? protectedPageMessage(row.specialLabel!) : undefined}
                  onClick={() => void trashRow(row)}
                  className="cursor-pointer text-error-500 hover:underline disabled:cursor-not-allowed disabled:no-underline disabled:opacity-50 dark:text-error-400"
                >
                  Trash
                </button>
              )}
            </span>
          ),
        },
      ],
    }),
    // `nonce` is not read in the config: bumping it rebuilds the object, and
    // the table's fetch effect keys on that, so it is what reloads the rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pageType, nonce, run, trashRow, trashRows, restoreRows, purgeRows, draftRows]
  );

  return (
    <>
      {actionError && (
        <p className="mb-3 text-sm text-error-600 dark:text-error-400">{actionError}</p>
      )}
      <AdminTable config={config} initialData={initialData} />
      {asking && (
        <ConfirmDialog {...asking.options} onConfirm={() => answer(true)} onCancel={() => answer(false)} />
      )}
    </>
  );
}
