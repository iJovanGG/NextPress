import RichTextControl from "NextPress/components/input-controls/components/RichTextControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, noRule, type ControlOfType, type ControlSettings } from "./defineControl";

export function richtextControl(settings: ControlSettings<"richtext">): ControlOfType<"richtext"> {
  return defineControl("richtext", settings, {
    component: RichTextControl,
    hasShape: Array.isArray,
    shapeError: "Must be a list of text nodes.",
    rules: noRule,
    empty: emptyOf,
  });
}
