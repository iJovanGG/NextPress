import { validateTypography } from "NextPress/components/input-controls/objectValidators";
import TypographyControl from "NextPress/components/input-controls/components/TypographyControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isRecord, type ControlOfType, type ControlSettings } from "./defineControl";

export function typographyControl(settings: ControlSettings<"typography">): ControlOfType<"typography"> {
  return defineControl("typography", settings, {
    component: TypographyControl,
    hasShape: isRecord,
    shapeError: "Must be a typography value.",
    rules: validateTypography,
    empty: emptyOf,
  });
}
