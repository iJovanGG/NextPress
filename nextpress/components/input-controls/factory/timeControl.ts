import { validateTime } from "NextPress/components/input-controls/basicValidators";
import TimeControl from "NextPress/components/input-controls/components/TimeControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, type ControlOfType, type ControlSettings, isText } from "./defineControl";

export function timeControl(settings: ControlSettings<"time">): ControlOfType<"time"> {
  return defineControl("time", settings, {
    component: TimeControl,
    hasShape: isText,
    shapeError: "Must be a time.",
    rules: validateTime,
    empty: emptyOf,
  });
}
