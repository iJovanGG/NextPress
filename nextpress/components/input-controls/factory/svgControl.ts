import { validateSvg } from "NextPress/components/input-controls/sourceValidators";
import SvgControlLoader from "NextPress/components/input-controls/components/SvgControlLoader";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isText, type ControlOfType, type ControlSettings } from "./defineControl";

export function svgControl(settings: ControlSettings<"svg">): ControlOfType<"svg"> {
  return defineControl("svg", settings, {
    component: SvgControlLoader,
    hasShape: isText,
    shapeError: "Must be text.",
    rules: validateSvg,
    empty: emptyOf,
  });
}
