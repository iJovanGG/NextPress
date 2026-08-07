import GradientControl from "NextPress/components/input-controls/components/GradientControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isRecord, noRule, type ControlOfType, type ControlSettings } from "./defineControl";

export function gradientControl(settings: ControlSettings<"gradient">): ControlOfType<"gradient"> {
  return defineControl("gradient", settings, {
    component: GradientControl,
    hasShape: isRecord,
    shapeError: "Must be a gradient value.",
    rules: noRule,
    empty: emptyOf,
  });
}
