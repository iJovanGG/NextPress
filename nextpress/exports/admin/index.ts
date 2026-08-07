// The admin-facing API a plugin may import from `nextpress/exports/admin`.
//
// A third barrel beside the server and client ones: these are React components
// for admin pages, so they belong in neither. Named exports only -- this barrel
// IS the allowlist.

export { default as AdminTable } from "NextPress/cpanel-components/table/AdminTable";
export { default as AdminPage } from "NextPress/cpanel-components/AdminPage";
export { default as AdminCard } from "NextPress/cpanel-components/AdminCard";
export {
  ErrorAlert,
  InfoAlert,
  SuccessAlert,
  WarningAlert,
} from "NextPress/cpanel-components/AdminAlert";

export type {
  AdminTableConfig,
  Column,
  GetData,
  SortDirection,
  TableQuery,
  TableResult,
} from "NextPress/cpanel-components/table/types";

export type {
  BooleanFilterField,
  DateRangeFilterField,
  FilterField,
  FilterType,
  FilterValues,
  NumberFilterField,
  SelectFilterField,
  SettingOption,
  SettingOptionsSource,
  TextFilterField,
} from "NextPress/cpanel-components/table/filterTypes";
