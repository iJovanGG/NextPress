import { validateFilePicker } from "NextPress/components/input-controls/objectValidators";
import FilePickerControl from "NextPress/components/input-controls/components/FilePickerControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isRecord, type ControlOfType, type ControlSettings } from "./defineControl";

export function filepickerControl(settings: ControlSettings<"filepicker">): ControlOfType<"filepicker"> {
  return defineControl("filepicker", settings, {
    component: FilePickerControl,
    hasShape: isRecord,
    shapeError: "Must be a picked file value.",
    rules: validateFilePicker,
    empty: emptyOf,
  });
}
