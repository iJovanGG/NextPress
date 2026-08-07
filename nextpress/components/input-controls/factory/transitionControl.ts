import TransitionControl from "NextPress/components/input-controls/components/TransitionControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isRecord, noRule, type ControlOfType, type ControlSettings } from "./defineControl";

export function transitionControl(settings: ControlSettings<"transition">): ControlOfType<"transition"> {
  return defineControl("transition", settings, {
    component: TransitionControl,
    hasShape: isRecord,
    shapeError: "Must be a transition value.",
    rules: noRule,
    empty: emptyOf,
  });
}
