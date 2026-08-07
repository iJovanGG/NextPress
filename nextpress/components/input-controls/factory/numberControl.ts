import { validateNumber } from "NextPress/components/input-controls/basicValidators";
import NumberControl from "NextPress/components/input-controls/components/NumberControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, type ControlOfType, type ControlSettings } from "./defineControl";

export function numberControl(settings: ControlSettings<"number">): ControlOfType<"number"> {
  return defineControl("number", settings, {
    component: NumberControl,
    hasShape: (value) => typeof value === "number" &&Number.isFinite(value),
    shapeError: "Must be a number.",
    rules: validateNumber,
    empty: emptyOf,
  });
}
