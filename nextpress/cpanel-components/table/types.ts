import type { ReactNode } from "react";
import type { FilterField, FilterValues } from "./filterTypes";

export type SortDirection = "asc" | "desc";

// A column of an admin table. `render` receives the whole row, so a cell can
// combine fields or format one.
export interface Column<Row = Record<string, unknown>> {
  key: string;
  label: string;
  sortable?: boolean;
  render?: (row: Row) => ReactNode | string;
}

// What the table asks getData for. Filters are whatever the declared
// FilterFields wrote into the URL.
export interface TableQuery {
  filters: FilterValues;
  sortKey?: string;
  sortDirection?: SortDirection;
  page: number;
  perPage: number;
}

// What getData returns. `total` is the unpaginated row count -- the table needs
// it to render the pager.
export interface TableResult<Row = Record<string, unknown>> {
  rows: Row[];
  total: number;
}

export type GetData<Row = Record<string, unknown>> = (
  query: TableQuery
) => Promise<TableResult<Row>>;

export interface BulkMethod<Row = Record<string, unknown>> {
  label: string;
  // Gets the checked rows. true clears the selection; false (cancelled or failed) keeps it.
  method: (rows: Row[]) => Promise<boolean>;
}

export interface AdminTableConfig<Row = Record<string, unknown>> {
  // Called per render, so a column list can depend on the current user.
  columns: () => Column<Row>[];
  getData: GetData<Row>;
  filters?: FilterField[];
  // Row identity for React keys. Defaults to the `id` field.
  rowKey?: (row: Row) => string | number;
  perPage?: number;
  defaultSortKey?: string;
  defaultSortDirection?: SortDirection;
  emptyMessage?: string;
  rowClassName?: (row: Row) => string | undefined;
  // No methods: no checkbox column and no bulk bar.
  bulkMethods?: (filters: FilterValues) => BulkMethod<Row>[];
  // A row that returns false gets a disabled checkbox, and Select all skips it.
  isSelectable?: (row: Row) => boolean;
  // The tooltip of the disabled checkbox.
  unselectableTitle?: (row: Row) => string | undefined;
}
