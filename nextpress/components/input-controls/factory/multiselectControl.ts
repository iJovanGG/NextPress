import { validateMultiSelect } from "NextPress/components/input-controls/objectValidators";
import MultiSelectControl from "NextPress/components/input-controls/components/MultiSelectControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, type ControlOfType, type ControlSettings } from "./defineControl";

export function multiselectControl(settings: ControlSettings<"multiselect">): ControlOfType<"multiselect"> {
  return defineControl("multiselect", settings, {
    component: MultiSelectControl,
    hasShape: Array.isArray,
    shapeError: "Must be a list of options.",
    rules: validateMultiSelect,
    empty: emptyOf,
  });
}
