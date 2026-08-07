"use client";

import { useMemo } from "react";
import Link from "next/link";
import AdminTable from "NextPress/cpanel-components/table/AdminTable";
import type {
  AdminTableConfig,
  TableResult,
} from "NextPress/cpanel-components/table/types";
import { formatDateTime } from "NextPress/helpers/format";
import type { UserListing } from "NextPress/db/queries/users";
import { fetchUsers } from "./actions";

export default function UsersTable({
  initialData,
  roles,
  canEdit,
  canDelete,
}: {
  initialData: TableResult<UserListing>;
  roles: { value: string; label: string }[];
  canEdit: boolean;
  canDelete: boolean;
}) {
  const config = useMemo<AdminTableConfig<UserListing>>(
    () => ({
      getData: (query) =>
        fetchUsers({
          search: query.filters.search,
          roleName: query.filters.roleName,
          sortKey: query.sortKey,
          sortDirection: query.sortDirection,
          page: query.page,
          perPage: query.perPage,
        }),
      rowKey: (row) => row.id,
      defaultSortKey: "createdAt",
      defaultSortDirection: "desc",
      emptyMessage: "No users match this filter.",

      filters: [
        {
          key: "search",
          type: "text",
          label: "Search",
          placeholder: "Name or email",
        },
        { key: "roleName", type: "select", label: "Role", options: roles },
      ],

      columns: () => [
        {
          key: "avatar",
          label: "",
          // An initial: the listing does not load the profile image.
          render: (row) => (
            <span className="flex size-8 items-center justify-center rounded-full bg-gray-200 text-xs font-medium text-gray-600 dark:bg-gray-700 dark:text-gray-300">
              {row.name.slice(0, 1).toUpperCase()}
            </span>
          ),
        },
        {
          key: "name",
          label: "Name",
          sortable: true,
          render: (row) =>
            canEdit ? (
              <Link
                href={`/cpanel/users/${row.id}`}
                className="font-medium text-brand-500 hover:underline dark:text-brand-400"
              >
                {row.name}
              </Link>
            ) : (
              <span className="font-medium">{row.name}</span>
            ),
        },
        { key: "email", label: "Email", sortable: true },
        {
          key: "roleName",
          label: "Role",
          sortable: true,
          render: (row) => (
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-theme-xs font-medium text-gray-700 dark:bg-white/5 dark:text-white/80">
              {roles.find((role) => role.value === row.roleName)?.label ??
                row.roleName}
            </span>
          ),
        },
        {
          key: "createdAt",
          label: "Registered",
          sortable: true,
          render: (row) => formatDateTime(row.createdAt),
        },
        {
          key: "actions",
          label: "",
          render: (row) => (
            <span className="flex justify-end gap-3 text-sm">
              {canEdit && (
                <Link
                  href={`/cpanel/users/${row.id}`}
                  className="text-brand-500 hover:underline dark:text-brand-400"
                >
                  Edit
                </Link>
              )}
              {canDelete && (
                <Link
                  href={`/cpanel/users/${row.id}/delete`}
                  className="text-error-500 hover:underline dark:text-error-400"
                >
                  Delete
                </Link>
              )}
            </span>
          ),
        },
      ],
    }),
    [roles, canEdit, canDelete]
  );

  return <AdminTable config={config} initialData={initialData} />;
}
