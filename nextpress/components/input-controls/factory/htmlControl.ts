import { validateTextarea } from "NextPress/components/input-controls/basicValidators";
import HtmlControlLoader from "NextPress/components/input-controls/components/HtmlControlLoader";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isText, type ControlOfType, type ControlSettings } from "./defineControl";

export function htmlControl(settings: ControlSettings<"html">): ControlOfType<"html"> {
  return defineControl("html", settings, {
    component: HtmlControlLoader,
    hasShape: isText,
    shapeError: "Must be text.",
    rules: validateTextarea,
    empty: emptyOf,
  });
}
