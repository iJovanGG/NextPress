"use client";

import { useMemo } from "react";
import Link from "next/link";
import AdminTable from "NextPress/cpanel-components/table/AdminTable";
import type {
  AdminTableConfig,
  TableResult,
} from "NextPress/cpanel-components/table/types";
import { ARCHIVE, LAYOUT, PAGE } from "NextPress/registries/types/templates";
import type { TemplateTableRow } from "NextPress/templates/templateList";

function alteredText(template: TemplateTableRow): string {
  if (template.usesPageLayout) return "Uses Page layout";
  if (template.usesCoreArchive) return "Uses core archive";
  return template.altered ? "Yes" : "No";
}

export default function TemplatesTable({
  rows,
  sources,
}: {
  rows: TemplateTableRow[];
  // Every source with a declared template, for the filter's options.
  sources: string[];
}) {
  const pageTypes = useMemo(() => [...new Set(rows.map((row) => row.pageType))].sort(), [rows]);

  const result = useMemo<TableResult<TemplateTableRow>>(
    () => ({ rows, total: rows.length }),
    [rows]
  );

  // Memoised so the table's fetch effect does not refetch on every render --
  // the config object is one of its dependencies.
  const config = useMemo<AdminTableConfig<TemplateTableRow>>(
    () => ({
      // Every declared template arrives with the page, so the filter is applied
      // here rather than by refetching.
      getData: async (query) => {
        const { source, pageType, type } = query.filters;
        const wanted = (value: unknown, actual: string) =>
          typeof value !== "string" || value === "" || value === actual;
        const filtered = rows.filter(
          (row) => wanted(source, row.source) && wanted(pageType, row.pageType) && wanted(type, row.type)
        );

        return { rows: filtered, total: filtered.length };
      },
      rowKey: (row) => `${row.pageType}:${row.type}`,
      perPage: rows.length || 1,
      emptyMessage: "No templates match the filters.",

      filters: [
        {
          key: "pageType",
          type: "select",
          label: "Page type",
          options: pageTypes.map((pageType) => ({ value: pageType, label: pageType })),
        },
        {
          key: "type",
          type: "select",
          label: "Type",
          options: [
            { value: LAYOUT, label: "layout" },
            { value: PAGE, label: "page" },
            { value: ARCHIVE, label: "archive" },
          ],
        },
        {
          key: "source",
          type: "select",
          label: "Source",
          options: sources.map((source) => ({
            value: source,
            label: source,
          })),
        },
      ],

      columns: () => [
        {
          key: "label",
          label: "Name",
          render: (row) => (
            <>
              <Link
                href={`/cpanel/page/builder?template=${row.pageType}&templateType=${row.type}`}
                className="font-medium text-brand-500 hover:underline dark:text-brand-400"
              >
                {row.label}
              </Link>
            </>
          ),
        },
        { key: "pageType", label: "Page type" },
        { key: "type", label: "Type" },
        { key: "source", label: "Source" },
        {
          key: "altered",
          label: "Altered",
          render: alteredText,
        },
      ],
    }),
    [result, rows, sources, pageTypes]
  );

  return <AdminTable config={config} initialData={result} />;
}
