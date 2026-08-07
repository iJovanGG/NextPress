"use server";

import { canCurrentUserUseBuilder } from "NextPress/guards/pageGuards";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { COLOR_FIELDS } from "./variableFields";

export interface PickerColor {
  // The full variable name, for example "--color-card".
  varName: string;
  label: string;
}

// The site colors of core and of the active addons that the builder color picker lists.
export async function getPickerColors(): Promise<PickerColor[]> {
  if (!(await canCurrentUserUseBuilder())) throw new Error("[nextpress] not authorised");

  const fields = [...COLOR_FIELDS, ...nextpressRegistries.colors.fields()];
  return fields
    .filter((field) => field.showInColorPicker === true)
    .map((field) => ({ varName: `--color-${field.name}`, label: field.label }));
}
