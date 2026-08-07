import FormRepeaterControl from "NextPress/components/input-controls/components/FormRepeaterControl";
import { repeaterItemTitle } from "NextPress/components/input-controls/types";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, type ControlOfType, type ControlSettings } from "./defineControl";

function itemProblem(control: ControlOfType<"repeater">, item: Record<string, unknown>, index: number): string | undefined {
  const subFields = new Map(control.fields.map((field) => [field.key, field]));

  for (const [key, value] of Object.entries(item)) {
    const subField = subFields.get(key);
    if (!subField) return `"${key}" is not a declared sub-field`;

    const problem = subField.control.validate(value);
    if (problem) return `${repeaterItemTitle(control.itemTitle, item, index + 1)}: ${subField.label ?? subField.key}: ${problem}`;
  }
  return undefined;
}

function repeaterProblem(control: ControlOfType<"repeater">, value: unknown): string | undefined {
  const items = value as unknown[];
  if (control.minItems !== undefined && items.length < control.minItems) return `Must have at least ${control.minItems} items`;
  if (control.maxItems !== undefined && items.length > control.maxItems) return `Must have at most ${control.maxItems} items`;

  for (const [index, item] of items.entries()) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) return "Must be a list of items";
    const problem = itemProblem(control, item as Record<string, unknown>, index);
    if (problem) return problem;
  }
  return undefined;
}

export function repeaterControl(settings: ControlSettings<"repeater">): ControlOfType<"repeater"> {
  return defineControl("repeater", settings, {
    component: FormRepeaterControl,
    hasShape: Array.isArray,
    shapeError: "Must be a list.",
    rules: repeaterProblem,
    empty: emptyOf,
  });
}
