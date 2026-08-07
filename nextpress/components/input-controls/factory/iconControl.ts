import { validateIcon } from "NextPress/components/input-controls/objectValidators";
import IconControl from "NextPress/components/input-controls/components/IconControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isRecord, type ControlOfType, type ControlSettings } from "./defineControl";

export function iconControl(settings: ControlSettings<"icon">): ControlOfType<"icon"> {
  return defineControl("icon", settings, {
    component: IconControl,
    hasShape: isRecord,
    shapeError: "Must be an icon value.",
    rules: validateIcon,
    empty: emptyOf,
  });
}
