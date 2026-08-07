import type { HtmlHighlightRule } from "NextPress/components/input-controls/types";
import { MAIL_TOKEN_PATTERN } from "./renderMail";

const FIELD_COLOR = "#c026d3";
const UNKNOWN_COLOR = "#dc2626";

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Declared fields first: the editor gives overlapping text to the earlier rule,
// so the catch-all only colours tokens a save would refuse.
export function mailFieldHighlights(mailFields: string[]): HtmlHighlightRule[] {
  const rules: HtmlHighlightRule[] = [];

  if (mailFields.length > 0) {
    const names = mailFields.map(escapeRegex).join("|");
    rules.push({ pattern: `\\{\\{(?:${names})\\}\\}`, color: FIELD_COLOR, bold: true });
  }
  rules.push({ pattern: MAIL_TOKEN_PATTERN, color: UNKNOWN_COLOR, bold: true });

  return rules;
}
