import { validateText } from "NextPress/components/input-controls/basicValidators";
import TextControl from "NextPress/components/input-controls/components/TextControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { EMAIL_PATTERN } from "./emailPattern";
import { defineControl, isText, type ControlOfType, type ControlSettings } from "./defineControl";

function isUrl(text: string): boolean {
  try {
    return ["http:", "https:"].includes(new URL(text).protocol);
  } catch {
    return false;
  }
}

function textProblem(control: ControlOfType<"text">, value: unknown): string | undefined {
  if (control.inputType === "email" && !EMAIL_PATTERN.test(String(value))) return "Must be an email address.";
  if (control.inputType === "url" && !isUrl(String(value))) return "Must be a URL that starts with http:// or https://.";
  return validateText(control, value);
}

export function textControl(settings: ControlSettings<"text">): ControlOfType<"text"> {
  return defineControl("text", settings, {
    component: TextControl,
    hasShape: isText,
    shapeError: "Must be text.",
    rules: textProblem,
    empty: emptyOf,
  });
}
