import FilterControl from "NextPress/components/input-controls/components/FilterControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isRecord, noRule, type ControlOfType, type ControlSettings } from "./defineControl";

export function filterControl(settings: ControlSettings<"filter">): ControlOfType<"filter"> {
  return defineControl("filter", settings, {
    component: FilterControl,
    hasShape: isRecord,
    shapeError: "Must be a filter value.",
    rules: noRule,
    empty: emptyOf,
  });
}
