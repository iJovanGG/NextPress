import { validateDimensions } from "NextPress/components/input-controls/objectValidators";
import DimensionsControl from "NextPress/components/input-controls/components/DimensionsControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isRecord, type ControlOfType, type ControlSettings } from "./defineControl";

export function dimensionsControl(settings: ControlSettings<"dimensions">): ControlOfType<"dimensions"> {
  return defineControl("dimensions", settings, {
    component: DimensionsControl,
    hasShape: isRecord,
    shapeError: "Must be a dimensions value.",
    rules: validateDimensions,
    empty: emptyOf,
  });
}
