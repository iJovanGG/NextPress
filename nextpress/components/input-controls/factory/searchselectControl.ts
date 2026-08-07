import SearchSelectControl from "NextPress/components/input-controls/components/SearchSelectControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isRecord, noRule, type ControlOfType, type ControlSettings } from "./defineControl";

function isOption(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const option = value as { value?: unknown; label?: unknown };
  return typeof option.value === "string" && typeof option.label === "string";
}

export function searchselectControl(settings: ControlSettings<"searchselect">): ControlOfType<"searchselect"> {
  return defineControl("searchselect", settings, {
    component: SearchSelectControl,
    hasShape: isOption,
    shapeError: "Must be one option.",
    rules: noRule,
    empty: emptyOf,
  });
}
