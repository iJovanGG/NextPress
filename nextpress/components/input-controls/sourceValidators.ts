import { parseAttributes } from "./attributeList";
import { scanCss } from "./cssSource";
import { isSingleSvg } from "NextPress/sanitize/markup";
import { validateTextarea } from "./basicValidators";
import type { CssControlConfig, TextareaControlConfig } from "./types";

// The validators that need the sanitizer or the CSS scanner. A form imports this file only for a control that uses them.
// No "use client": the save action validates with these on the server.

type TextareaRules = Pick<TextareaControlConfig, "maxLength">;
type CssRules = Pick<CssControlConfig, "maxLength" | "scopeKeyword">;

// Also refuses CSS that could change the rules after it in a shared
// stylesheet, or reach outside its scope keyword (see scanCss).
export function validateCss(field: CssRules, value: unknown): string | undefined {
  return (
    validateTextarea(field, value) ??
    scanCss(String(value), { scopeKeyword: field.scopeKeyword }).problem
  );
}

export function validateSvg(field: TextareaRules, value: unknown): string | undefined {
  const text = String(value);
  return validateTextarea(field, text) ?? (isSingleSvg(text) ? undefined : "Must be one <svg> element");
}

// Names the first line that the renderers would leave out.
export function validateAttributes(field: TextareaRules, value: unknown): string | undefined {
  return validateTextarea(field, value) ?? parseAttributes(String(value)).problems[0];
}

