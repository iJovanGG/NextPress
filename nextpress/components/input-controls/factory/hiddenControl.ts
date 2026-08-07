
import HiddenControl from "NextPress/components/input-controls/components/HiddenControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, type ControlOfType, type ControlSettings, isText, noRule } from "./defineControl";

export function hiddenControl(settings: ControlSettings<"hidden">): ControlOfType<"hidden"> {
  return defineControl("hidden", settings, {
    component: HiddenControl,
    hasShape: isText,
    shapeError: "Must be text.",
    rules: noRule,
    empty: emptyOf,
  });
}
