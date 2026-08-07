"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import AdminTable from "NextPress/cpanel-components/table/AdminTable";
import type { AdminTableConfig, TableResult } from "NextPress/cpanel-components/table/types";
import type { TermSortKey } from "NextPress/db/queries/terms";
import type { TermTableRow } from "./termTableRows";
import { deleteTermAction, fetchTerms } from "./actions";
import type { TermActionResult } from "./termActionTypes";
import TermDeleteModal from "./TermDeleteModal";

const LINK = "text-brand-500 hover:underline dark:text-brand-400";

export default function TermsTable({
  initialData,
  taxonomyName,
  defaultSortKey,
  routable,
  canEdit,
  canDelete,
}: {
  initialData: TableResult<TermTableRow>;
  taxonomyName: string;
  defaultSortKey: TermSortKey;
  routable: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  // Bumped after a delete: the config is a dependency of the table's fetch.
  const [nonce, setNonce] = useState(0);
  const [actionError, setActionError] = useState<string | undefined>();
  const [deleting, setDeleting] = useState<TermTableRow>();

  const run = useCallback(async (pending: Promise<TermActionResult>) => {
    const result = await pending;
    if (result.ok) {
      setActionError(undefined);
      setNonce((value) => value + 1);
      return;
    }
    setActionError(result.error);
  }, []);

  const config = useMemo<AdminTableConfig<TermTableRow>>(
    () => ({
      getData: (query) => fetchTerms(taxonomyName, query),
      rowKey: (row) => row.id,
      defaultSortKey,
      defaultSortDirection: "asc",
      emptyMessage: "No items yet.",
      filters: [{ key: "search", type: "text", label: "Search", placeholder: "Title or slug" }],
      columns: () => [
        {
          key: "title",
          label: "Title",
          sortable: true,
          render: (row) => {
            const title = `${"— ".repeat(row.indent)}${row.title}`;
            return canEdit ? (
              <Link href={`/cpanel/taxonomies/${taxonomyName}/${row.id}`} className={`font-medium ${LINK}`}>
                {title}
              </Link>
            ) : (
              <span className="font-medium">{title}</span>
            );
          },
        },
        { key: "slug", label: "Slug", sortable: true, render: (row) => row.slug },
        ...(routable
          ? [
              {
                key: "path",
                label: "URL",
                render: (row: TermTableRow) => (
                  <span className="text-xs text-gray-500 dark:text-gray-400">/{row.path}</span>
                ),
              },
            ]
          : []),
        {
          key: "actions",
          label: "",
          render: (row) => (
            <span className="flex gap-3">
              {row.path !== null && (
                <Link href={`/${row.path}`} className={LINK}>
                  View
                </Link>
              )}
              {canEdit && (
                <Link href={`/cpanel/taxonomies/${taxonomyName}/${row.id}`} className={LINK}>
                  Edit
                </Link>
              )}
              {canEdit && (
                <Link href={`/cpanel/taxonomies/${taxonomyName}/${row.id}/order`} className={LINK}>
                  Order pages
                </Link>
              )}
              {canDelete && (
                <button
                  type="button"
                  onClick={() => setDeleting(row)}
                  className="cursor-pointer text-error-500 hover:underline dark:text-error-400"
                >
                  Delete
                </button>
              )}
            </span>
          ),
        },
      ],
    }),
    // `nonce` is not read in the config: bumping it rebuilds the object, which
    // is what reloads the rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [taxonomyName, defaultSortKey, routable, canEdit, canDelete, nonce, run]
  );

  return (
    <>
      {actionError && (
        <p className="mb-3 text-sm text-error-600 dark:text-error-400">{actionError}</p>
      )}
      <AdminTable config={config} initialData={initialData} />
      {deleting && (
        <TermDeleteModal
          title={deleting.title}
          routable={routable}
          onCancel={() => setDeleting(undefined)}
          onConfirm={(createRedirectRoute) => {
            setDeleting(undefined);
            run(deleteTermAction(taxonomyName, deleting.id, createRedirectRoute));
          }}
        />
      )}
    </>
  );
}
