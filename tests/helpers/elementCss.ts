import { readFileSync } from "node:fs";
import path from "node:path";

const ELEMENT_CSS = readFileSync(path.join(process.cwd(), "nextpress/styles/element-variables.css"), "utf8");

// The declarations of the element stylesheet rule whose selector list starts with `selector`, or "" when it has none.
export function elementRule(selector: string): string {
  const start = ELEMENT_CSS.search(new RegExp(`^${selector.replace(/[.>]/g, "\\$&")}[ ,]`, "m"));
  if (start < 0) return "";
  return ELEMENT_CSS.slice(start, ELEMENT_CSS.indexOf("\n}", start));
}
