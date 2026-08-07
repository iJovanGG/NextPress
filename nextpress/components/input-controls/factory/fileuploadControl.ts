import { validateFileUpload } from "NextPress/components/input-controls/basicValidators";
import FileUploadControl from "NextPress/components/input-controls/components/FileUploadControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, type ControlOfType, type ControlSettings } from "./defineControl";

export function fileuploadControl(settings: ControlSettings<"fileupload">): ControlOfType<"fileupload"> {
  return defineControl("fileupload", settings, {
    component: FileUploadControl,
    hasShape: Array.isArray,
    shapeError: "Must be a list of upload ids.",
    rules: validateFileUpload,
    empty: emptyOf,
  });
}
