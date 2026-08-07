// The parts of the CSS cascade that applied_css needs, on the text of the rules.

export type Specificity = [number, number, number];

// Splits at the commas that are not inside (), [] or a string.
export function splitTop(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at];
    if (quote) {
      if (char === "\\") at += 1;
      else if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(" || char === "[") depth += 1;
    else if (char === ")" || char === "]") depth -= 1;
    else if (char === "," && depth === 0) {
      parts.push(text.slice(start, at).trim());
      start = at + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts.filter((part) => part !== "");
}

const higher = (a: Specificity, b: Specificity): Specificity => (compareSpecificity(a, b) >= 0 ? a : b);

export function compareSpecificity(a: Specificity, b: Specificity): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

const LEGACY_ELEMENTS = new Set(["before", "after", "first-line", "first-letter"]);

// The text up to the ")" that closes the "(" at `open`.
function groupEnd(text: string, open: number): number {
  let depth = 0;
  let quote = "";
  for (let at = open; at < text.length; at += 1) {
    const char = text[at];
    if (quote) {
      if (char === "\\") at += 1;
      else if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(") depth += 1;
    else if (char === ")" && (depth -= 1) === 0) return at;
  }
  return text.length;
}

// The specificity of one complex selector. :where() counts nothing, and :is(), :not() and :has()
// count their most specific argument.
export function specificity(selector: string): Specificity {
  const total: Specificity = [0, 0, 0];
  const NAME = /[\w-]+|\\.|[^\x00-\x7f]/y;
  const name = (at: number) => {
    let end = at;
    for (;;) {
      NAME.lastIndex = end;
      const found = NAME.exec(selector);
      if (!found) return end;
      end += found[0].length;
    }
  };

  let at = 0;
  while (at < selector.length) {
    const char = selector[at];
    if (char === "#") {
      total[0] += 1;
      at = name(at + 1);
    } else if (char === ".") {
      total[1] += 1;
      at = name(at + 1);
    } else if (char === "[") {
      total[1] += 1;
      const close = selector.indexOf("]", at);
      at = close === -1 ? selector.length : close + 1;
    } else if (char === ":") {
      const element = selector[at + 1] === ":";
      const start = at + (element ? 2 : 1);
      const end = name(start);
      const pseudo = selector.slice(start, end).toLowerCase();
      at = end;
      if (selector[at] === "(") {
        const close = groupEnd(selector, at);
        const inner = selector.slice(at + 1, close);
        at = close + 1;
        if (pseudo === "where") continue;
        if (pseudo === "is" || pseudo === "not" || pseudo === "has" || pseudo === "matches") {
          const best = splitTop(inner).map(specificity).reduce(higher, [0, 0, 0] as Specificity);
          total[0] += best[0];
          total[1] += best[1];
          total[2] += best[2];
          continue;
        }
      }
      if (element || LEGACY_ELEMENTS.has(pseudo)) total[2] += 1;
      else total[1] += 1;
    } else if (/[\w\\]/.test(char) || char.charCodeAt(0) > 127) {
      total[2] += 1;
      at = name(at);
    } else {
      at += 1;
    }
  }
  return total;
}

export interface Declaration {
  property: string;
  value: string;
  important: boolean;
}

// The declarations of a rule body, as written: a shorthand stays a shorthand.
export function declarationsOf(cssText: string): Declaration[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let at = 0; at < cssText.length; at += 1) {
    const char = cssText[at];
    if (quote) {
      if (char === "\\") at += 1;
      else if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    else if (char === ";" && depth === 0) {
      parts.push(cssText.slice(start, at));
      start = at + 1;
    }
  }
  parts.push(cssText.slice(start));

  return parts.flatMap((part) => {
    const colon = part.indexOf(":");
    if (colon === -1) return [];
    const property = part.slice(0, colon).trim();
    const raw = part.slice(colon + 1).trim();
    const important = /!\s*important\s*$/i.test(raw);
    const value = raw.replace(/\s*!\s*important\s*$/i, "").trim();
    return property && value ? [{ property, value, important }] : [];
  });
}

const FEATURE = /^\(\s*(min-|max-)?(width|height)\s*(?::\s*([\d.]+)(px|em|rem)\s*)?\)$/i;
const RANGE = /^\(\s*(width|height)\s*(<=|>=|<|>|=)\s*([\d.]+)(px|em|rem)\s*\)$/i;

const toPx = (value: string, unit: string) => Number(value) * (unit.toLowerCase() === "px" ? 1 : 16);

const RANGE_TESTS: Record<string, (size: number, limit: number) => boolean> = {
  "<=": (size, limit) => size <= limit,
  ">=": (size, limit) => size >= limit,
  "<": (size, limit) => size < limit,
  ">": (size, limit) => size > limit,
  "=": (size, limit) => size === limit,
};

// The size of the box decides a size feature. A part that is not a size feature goes to the browser.
function partMatches(part: string, width: number, height: number): boolean {
  const feature = FEATURE.exec(part);
  if (feature?.[3]) {
    const size = feature[2].toLowerCase() === "width" ? width : height;
    const limit = toPx(feature[3], feature[4]);
    const prefix = feature[1]?.toLowerCase();
    return prefix === "min-" ? size >= limit : prefix === "max-" ? size <= limit : size === limit;
  }
  const range = RANGE.exec(part);
  if (range) {
    return RANGE_TESTS[range[2]](range[1].toLowerCase() === "width" ? width : height, toPx(range[3], range[4]));
  }
  return typeof matchMedia === "function" ? matchMedia(part).matches : false;
}

function queryMatches(query: string, width: number, height: number): boolean {
  let text = query.trim().toLowerCase();
  const negated = text.startsWith("not ");
  if (negated) text = text.slice(4).trim();
  text = text.replace(/^only\s+/, "");

  let type = "all";
  const typed = /^(all|screen|print|speech)\b\s*(?:and\s+)?/.exec(text);
  if (typed) {
    type = typed[1];
    text = text.slice(typed[0].length);
  }
  const shows = type === "all" || type === "screen";
  const parts = text === "" ? [] : text.split(/\s+and\s+/);
  const result = shows && parts.every((part) => partMatches(part.trim(), width, height));
  return negated ? !result : result;
}

// Whether a media query list matches a canvas of this size: the canvas, not the window, is the screen.
export function mediaMatches(queries: string, width: number, height: number): boolean {
  return splitTop(queries).some((query) => queryMatches(query, width, height));
}
