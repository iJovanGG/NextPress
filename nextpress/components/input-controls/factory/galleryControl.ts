import { validateGallery } from "NextPress/components/input-controls/objectValidators";
import GalleryControl from "NextPress/components/input-controls/components/GalleryControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, type ControlOfType, type ControlSettings } from "./defineControl";

export function galleryControl(settings: ControlSettings<"gallery">): ControlOfType<"gallery"> {
  return defineControl("gallery", settings, {
    component: GalleryControl,
    hasShape: Array.isArray,
    shapeError: "Must be a list of picked files.",
    rules: validateGallery,
    empty: emptyOf,
  });
}
