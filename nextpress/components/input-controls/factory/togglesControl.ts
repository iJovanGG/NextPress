import { validateToggles } from "NextPress/components/input-controls/basicValidators";
import TogglesControl from "NextPress/components/input-controls/components/TogglesControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, type ControlOfType, type ControlSettings, isTextList } from "./defineControl";

export function togglesControl(settings: ControlSettings<"toggles">): ControlOfType<"toggles"> {
  return defineControl("toggles", settings, {
    component: TogglesControl,
    hasShape: isTextList,
    shapeError: "Must be a list of options.",
    rules: validateToggles,
    empty: emptyOf,
  });
}
