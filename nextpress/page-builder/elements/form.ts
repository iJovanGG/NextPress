import type { ContentField, StyleField } from "NextPress/page-builder/element-settings/settingsTypes";
import type { StoredFormField } from "NextPress/forms/shared/formTypes";
import type { FormOptions } from "NextPress/forms/shared/formOptions";
import { ALIGN_LABELS, buttonSettings, POSITIONS } from "./basic";

// The form select takes its options from the stored forms, through the options loader.
export const FORM_TITLES_SOURCE = "core:formTitles";

// The options a page needs. The others, such as the mail addresses, stay on the server.
export type DisplayedFormOptions = Pick<FormOptions, "type" | "targetUrl" | "prepareUrl" | "successText" | "sendAgain" | "sendAgainLabel" | "botDetection">;

export interface DisplayedForm {
  id: number;
  submitLabel: string;
  fields: StoredFormField[];
  options: DisplayedFormOptions;
}

const BUTTON_LOOK_KEYS = ["variant", "size", "fullWidth"];

export const formSettings: ContentField[] = [
  { key: "form", type: "select", label: "Form", options: FORM_TITLES_SOURCE },
  ...buttonSettings.filter((field) => BUTTON_LOOK_KEYS.includes(field.key)),
  {
    key: "buttonAlignment",
    type: "select",
    label: "Button Alignment",
    default: "start",
    options: POSITIONS.map((value) => ({ value, label: ALIGN_LABELS[value] })),
    condition: { terms: [{ name: "fullWidth", operator: "!=", value: true }] },
  },
];

const GAP = { type: "length", min: 0, max: 1000 } as const;

export const formStyleSettings: StyleField[] = [
  { key: "columnGap", label: "Column Gap", cssVariable: "--np-form-column-gap", ...GAP },
  { key: "rowGap", label: "Row Gap", cssVariable: "--np-form-row-gap", ...GAP },
];

export function selectedFormId(settings: Record<string, unknown>): number | undefined {
  const id = Number(settings.form);
  return Number.isInteger(id) && id > 0 ? id : undefined;
}
