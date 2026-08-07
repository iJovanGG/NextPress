
import BooleanControl from "NextPress/components/input-controls/components/BooleanControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, type ControlOfType, type ControlSettings, noRule } from "./defineControl";

export function booleanControl(settings: ControlSettings<"boolean">): ControlOfType<"boolean"> {
  return defineControl("boolean", settings, {
    component: BooleanControl,
    hasShape: (value) => typeof value === "boolean",
    shapeError: "Must be on or off.",
    rules: noRule,
    empty: emptyOf,
  });
}
