import { validateSelect } from "NextPress/components/input-controls/basicValidators";
import RadioControl from "NextPress/components/input-controls/components/RadioControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, type ControlOfType, type ControlSettings, isText } from "./defineControl";

export function radioControl(settings: ControlSettings<"radio">): ControlOfType<"radio"> {
  return defineControl("radio", settings, {
    component: RadioControl,
    hasShape: isText,
    shapeError: "Not one of the allowed options.",
    rules: validateSelect,
    empty: emptyOf,
  });
}
