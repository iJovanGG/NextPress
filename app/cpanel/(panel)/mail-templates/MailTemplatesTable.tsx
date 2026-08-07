"use client";

import { useMemo } from "react";
import Link from "next/link";
import AdminTable from "NextPress/cpanel-components/table/AdminTable";
import type {
  AdminTableConfig,
  TableResult,
} from "NextPress/cpanel-components/table/types";

export interface MailTemplateRow {
  name: string;
  owner: string;
  label: string;
  description: string;
  edited: boolean;
}

export default function MailTemplatesTable({ rows }: { rows: MailTemplateRow[] }) {
  const result = useMemo<TableResult<MailTemplateRow>>(
    () => ({ rows, total: rows.length }),
    [rows]
  );

  // Memoised so the table's fetch effect does not refetch on every render --
  // the config object is one of its dependencies.
  const config = useMemo<AdminTableConfig<MailTemplateRow>>(
    () => ({
      getData: async () => result,
      rowKey: (row) => row.name,
      perPage: rows.length || 1,
      emptyMessage: "No mail templates.",

      columns: () => [
        {
          key: "label",
          label: "Label",
          render: (row) => (
            <>
              <Link
                href={`/cpanel/mail-templates/${encodeURIComponent(row.name)}`}
                className="font-medium text-brand-500 hover:underline dark:text-brand-400"
              >
                {row.label}
              </Link>
              {row.edited && (
                <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-theme-xs font-medium text-gray-700 dark:bg-white/5 dark:text-white/80">
                  edited
                </span>
              )}
              {row.description && (
                <span className="mt-0.5 block text-xs text-gray-500">
                  {row.description}
                </span>
              )}
            </>
          ),
        },
        { key: "name", label: "Name" },
        { key: "owner", label: "Owner" },
      ],
    }),
    [result, rows]
  );

  return <AdminTable config={config} initialData={result} />;
}
