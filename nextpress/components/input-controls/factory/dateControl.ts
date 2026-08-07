import { validateDate } from "NextPress/components/input-controls/basicValidators";
import DateControl from "NextPress/components/input-controls/components/DateControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, type ControlOfType, type ControlSettings, isText } from "./defineControl";

export function dateControl(settings: ControlSettings<"date">): ControlOfType<"date"> {
  return defineControl("date", settings, {
    component: DateControl,
    hasShape: isText,
    shapeError: "Must be a date.",
    rules: validateDate,
    empty: emptyOf,
  });
}
