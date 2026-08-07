import { validateAttributes } from "NextPress/components/input-controls/sourceValidators";
import AttributesControl from "NextPress/components/input-controls/components/AttributesControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isText, type ControlOfType, type ControlSettings } from "./defineControl";

export function attributesControl(settings: ControlSettings<"attributes">): ControlOfType<"attributes"> {
  return defineControl("attributes", settings, {
    component: AttributesControl,
    hasShape: isText,
    shapeError: "Must be text.",
    rules: validateAttributes,
    empty: emptyOf,
  });
}
