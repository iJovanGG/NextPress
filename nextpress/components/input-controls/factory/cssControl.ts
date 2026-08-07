import { validateCss } from "NextPress/components/input-controls/sourceValidators";
import CssControlLoader from "NextPress/components/input-controls/components/CssControlLoader";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isText, type ControlOfType, type ControlSettings } from "./defineControl";

export function cssControl(settings: ControlSettings<"css">): ControlOfType<"css"> {
  return defineControl("css", settings, {
    component: CssControlLoader,
    hasShape: isText,
    shapeError: "Must be text.",
    rules: validateCss,
    empty: emptyOf,
  });
}
