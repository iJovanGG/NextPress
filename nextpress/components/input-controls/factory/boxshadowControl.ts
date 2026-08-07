import BoxShadowControl from "NextPress/components/input-controls/components/BoxShadowControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isRecord, noRule, type ControlOfType, type ControlSettings } from "./defineControl";

export function boxshadowControl(settings: ControlSettings<"boxshadow">): ControlOfType<"boxshadow"> {
  return defineControl("boxshadow", settings, {
    component: BoxShadowControl,
    hasShape: isRecord,
    shapeError: "Must be a box shadow value.",
    rules: noRule,
    empty: emptyOf,
  });
}
