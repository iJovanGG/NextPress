import { validateTextarea } from "NextPress/components/input-controls/basicValidators";
import TextareaControl from "NextPress/components/input-controls/components/TextareaControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, type ControlOfType, type ControlSettings, isText } from "./defineControl";

export function textareaControl(settings: ControlSettings<"textarea">): ControlOfType<"textarea"> {
  return defineControl("textarea", settings, {
    component: TextareaControl,
    hasShape: isText,
    shapeError: "Must be text.",
    rules: validateTextarea,
    empty: emptyOf,
  });
}
