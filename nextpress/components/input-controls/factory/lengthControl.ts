import { validateLength } from "NextPress/components/input-controls/objectValidators";
import LengthControl from "NextPress/components/input-controls/components/LengthControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isRecord, type ControlOfType, type ControlSettings } from "./defineControl";

export function lengthControl(settings: ControlSettings<"length">): ControlOfType<"length"> {
  return defineControl("length", settings, {
    component: LengthControl,
    hasShape: (value) => value === "auto" || isRecord(value),
    shapeError: "Must be a length.",
    rules: validateLength,
    empty: emptyOf,
  });
}
