import { validateDateTime } from "NextPress/components/input-controls/basicValidators";
import DateTimeControl from "NextPress/components/input-controls/components/DateTimeControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, type ControlOfType, type ControlSettings, isText } from "./defineControl";

export function datetimeControl(settings: ControlSettings<"datetime">): ControlOfType<"datetime"> {
  return defineControl("datetime", settings, {
    component: DateTimeControl,
    hasShape: isText,
    shapeError: "Must be a date and time.",
    rules: validateDateTime,
    empty: emptyOf,
  });
}
