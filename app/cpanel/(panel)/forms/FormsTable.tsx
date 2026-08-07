"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PrimaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import ConfirmDialog from "NextPress/cpanel-components/ConfirmDialog";
import AdminTable from "NextPress/cpanel-components/table/AdminTable";
import type { AdminTableConfig, TableResult } from "NextPress/cpanel-components/table/types";
import { inputClasses } from "NextPress/components/input-controls/types";
import { createFormAction, deleteFormAction } from "./actions";

export interface FormListItem {
  id: number;
  title: string;
}

export default function FormsTable({ items }: { items: FormListItem[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string>();
  const [deleting, setDeleting] = useState<FormListItem>();

  const result = useMemo<TableResult<FormListItem>>(() => ({ rows: items, total: items.length }), [items]);

  // Memoised so the table's fetch effect does not refetch on every render.
  const config = useMemo<AdminTableConfig<FormListItem>>(
    () => ({
      getData: async () => result,
      rowKey: (item) => item.id,
      perPage: items.length || 1,
      emptyMessage: "No forms yet.",
      columns: () => [
        {
          key: "title",
          label: "Title",
          render: (item) => (
            <Link
              href={`/cpanel/forms/${item.id}`}
              className="font-medium text-brand-500 hover:underline dark:text-brand-400"
            >
              {item.title}
            </Link>
          ),
        },
        {
          key: "actions",
          label: "",
          render: (item) => (
            <span className="flex justify-end gap-3 text-sm">
              <Link
                href={`/cpanel/forms/${item.id}/submissions`}
                className="text-brand-500 hover:underline dark:text-brand-400"
              >
                Submissions
              </Link>
              <button
                type="button"
                onClick={() => setDeleting(item)}
                className="cursor-pointer text-error-500 hover:underline dark:text-error-400"
              >
                Delete
              </button>
            </span>
          ),
        },
      ],
    }),
    [result, items]
  );

  function create() {
    startTransition(async () => {
      const created = await createFormAction(title);
      if (!created.ok) {
        setError(created.error);
        return;
      }
      setError(undefined);
      setTitle("");
      router.refresh();
    });
  }

  function confirmDelete(form: FormListItem) {
    setDeleting(undefined);
    startTransition(async () => {
      const deleted = await deleteFormAction(form.id);
      if (!deleted.ok) {
        setError(deleted.error);
        return;
      }
      setError(undefined);
      router.refresh();
    });
  }

  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          create();
        }}
        className="mb-4 flex max-w-xl items-center gap-3"
      >
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Title of a new form"
          aria-label="Title of a new form"
          className={inputClasses("regular")}
        />
        <PrimaryAdminButton type="submit" disabled={pending}>
          Add form
        </PrimaryAdminButton>
      </form>
      {error && <p className="mb-3 text-sm text-error-600 dark:text-error-400">{error}</p>}
      <AdminTable config={config} initialData={result} />
      {deleting && (
        <ConfirmDialog
          title="Delete form"
          message={`Delete "${deleting.title}"? This cannot be undone.`}
          confirmLabel="Delete"
          onCancel={() => setDeleting(undefined)}
          onConfirm={() => confirmDelete(deleting)}
        />
      )}
    </>
  );
}
