import ColorControl from "NextPress/components/input-controls/components/ColorControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isText, noRule, type ControlOfType, type ControlSettings } from "./defineControl";

export function colorControl(settings: ControlSettings<"color">): ControlOfType<"color"> {
  return defineControl("color", settings, {
    component: ColorControl,
    hasShape: isText,
    shapeError: "Must be text.",
    rules: noRule,
    empty: emptyOf,
  });
}
