import { validateSelect } from "NextPress/components/input-controls/basicValidators";
import SelectControl from "NextPress/components/input-controls/components/SelectControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isText, isTextList, type ControlOfType, type ControlSettings } from "./defineControl";

export function selectControl(settings: ControlSettings<"select">): ControlOfType<"select"> {
  return defineControl("select", settings, {
    component: SelectControl,
    hasShape: (value, control) => (control.multiple ? isTextList(value) : isText(value)),
    shapeError: "Not one of the allowed options.",
    rules: validateSelect,
    empty: emptyOf,
  });
}
