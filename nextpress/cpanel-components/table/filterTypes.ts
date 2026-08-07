import type {
  SettingOption,
  SettingOptionsSource,
} from "NextPress/page-builder/element-settings/settingsTypes";

// Filter fields for an admin table. Deliberately separate from SettingField:
// that union carries style-panel concepts (dimensions, typography, tabs) that
// mean nothing in a filter bar. The option primitives are shared, so a
// "file:<path>;function:<export>" options source works the same way here.

export type { SettingOption, SettingOptionsSource };

interface FilterFieldBase {
  // The search-param name this filter reads and writes.
  key: string;
  label?: string;
  placeholder?: string;
}

export interface TextFilterField extends FilterFieldBase {
  type: "text";
  // A text of 1 to minLength-1 characters shows a warning and is not committed.
  minLength?: number;
}

export interface SelectFilterField extends FilterFieldBase {
  type: "select";
  options: SettingOptionsSource;
  // Label for the unfiltered state. Defaults to "All".
  emptyLabel?: string;
}

export interface BooleanFilterField extends FilterFieldBase {
  type: "boolean";
}

export interface NumberFilterField extends FilterFieldBase {
  type: "number";
  min?: number;
  max?: number;
  step?: number;
}

// Written to search params as two keys: `<key>From` and `<key>To`.
export interface DateRangeFilterField extends FilterFieldBase {
  type: "daterange";
}

export type FilterField =
  | TextFilterField
  | SelectFilterField
  | BooleanFilterField
  | NumberFilterField
  | DateRangeFilterField;

// Derived, not hand-listed, so the two cannot drift apart.
export type FilterType = FilterField["type"];

// Current filter state, keyed by FilterField.key.
export type FilterValues = Record<string, string>;
