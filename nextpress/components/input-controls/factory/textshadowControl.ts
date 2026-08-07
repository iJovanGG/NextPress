import TextShadowControl from "NextPress/components/input-controls/components/TextShadowControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isRecord, noRule, type ControlOfType, type ControlSettings } from "./defineControl";

export function textshadowControl(settings: ControlSettings<"textshadow">): ControlOfType<"textshadow"> {
  return defineControl("textshadow", settings, {
    component: TextShadowControl,
    hasShape: isRecord,
    shapeError: "Must be a text shadow value.",
    rules: noRule,
    empty: emptyOf,
  });
}
