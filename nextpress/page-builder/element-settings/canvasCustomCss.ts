import type { AtRuleRewrite } from "NextPress/components/input-controls/cssSource";

// Changes the author's custom CSS for the builder canvas, which is a query
// container: a width or height query reads the canvas, not the window.

const SIZE_FEATURES = new Set(["width", "height", "aspect-ratio", "orientation"]);

// The parts of a text split on `separator` outside parentheses.
function splitTopLevel(text: string, separator: RegExp): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === "(") depth += 1;
    else if (text[index] === ")") depth -= 1;
    else if (depth === 0) {
      const match = separator.exec(text.slice(index));
      if (match?.index === 0) {
        parts.push(text.slice(start, index).trim());
        index += match[0].length - 1;
        start = index + 1;
      }
    }
  }
  return [...parts, text.slice(start).trim()];
}

// The feature name of one "(...)" group: "(max-width: 1px)", "(width >= 1px)"
// and "(1px < width < 2px)" all give "width".
function featureName(group: string): string {
  const inner = group.slice(1, -1).trim();
  const name = /^[a-z-]+(?=\s*(?::|[<>=]|$))/i.exec(inner)?.[0] ?? /[<>=]\s*([a-z-]+)\s*(?:[<>=]|$)/i.exec(inner)?.[1];
  return (name ?? "").toLowerCase().replace(/^(min|max)-/, "");
}

const isSize = (group: string) => SIZE_FEATURES.has(featureName(group));

// Whether the text is one "(...)" group, not "(a) or (b)".
function isOneGroup(text: string): boolean {
  if (!text.startsWith("(")) return false;
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === "(") depth += 1;
    else if (text[index] === ")") depth -= 1;
    if (depth === 0) return index === text.length - 1;
  }
  return false;
}

type Query =
  | { kind: "never" }
  | { kind: "always" }
  // A condition that cannot be split, kept as one text.
  | { kind: "whole"; size: boolean; media: boolean; text: string }
  | { kind: "parts"; size: string[]; media: string[] };

function parseQuery(raw: string): Query {
  let rest = raw.trim().replace(/^only\s+/i, "");
  const type = /^(not\s+)?([a-z-]+)(?:\s+and\s+|\s*$)/i.exec(rest);
  if (type && !rest.startsWith("(")) {
    const screen = ["screen", "all"].includes(type[2].toLowerCase());
    // "not print" is true on every screen, "print" on none.
    if (type[1]) return screen ? { kind: "whole", size: false, media: true, text: rest } : { kind: "always" };
    if (!screen) return { kind: "never" };
    rest = rest.slice(type[0].length);
  }
  if (rest === "") return { kind: "always" };

  const groups = splitTopLevel(rest, /^\s+and\s+/i);
  if (groups.every(isOneGroup)) {
    return { kind: "parts", size: groups.filter(isSize), media: groups.filter((group) => !isSize(group)) };
  }
  // "or" or "not" at the top level: the kinds cannot be split apart.
  const all = rest.match(/\([^()]*\)/g) ?? [];
  return { kind: "whole", size: all.some(isSize), media: all.some((group) => !isSize(group)), text: rest };
}

// One query's condition for @container, or undefined when it has other features.
function sizeOnly(query: Query): string | undefined {
  if (query.kind === "parts") return query.media.length === 0 ? query.size.join(" and ") : undefined;
  if (query.kind === "whole") return query.media ? undefined : query.text;
  return undefined;
}

const hasSize = (query: Query) =>
  (query.kind === "parts" && query.size.length > 0) || (query.kind === "whole" && query.size);

// The canvas form of a @media query list. Undefined removes the block.
function rewriteMedia(queries: string): AtRuleRewrite | undefined {
  const parsed = splitTopLevel(queries, /^,/).map(parseQuery).filter((query) => query.kind !== "never");
  if (parsed.length === 0) return undefined;
  if (parsed.some((query) => query.kind === "always")) return { prelude: "@media all" };

  const sizes = parsed.map(sizeOnly);
  if (sizes.every((size) => size !== undefined)) {
    // "a and b" needs parentheses before "or" joins it.
    const joined = sizes.map((size) => (parsed.length > 1 && /\s+and\s+/i.test(size) ? `(${size})` : size));
    return { prelude: `@container ${joined.join(" or ")}` };
  }

  const [query] = parsed;
  if (parsed.length === 1 && query.kind === "parts") {
    const media = `@media ${query.media.join(" and ")}`;
    return query.size.length === 0
      ? { prelude: media }
      : { prelude: `${media} { @container ${query.size.join(" and ")}`, close: "}" };
  }
  // A mixed list would need the block once for each query, so it reads the window.
  if (parsed.some(hasSize)) console.warn(`The canvas reads the window width for "@media ${queries}".`);
  return { prelude: `@media ${parsed.length === 1 && query.kind === "whole" ? query.text : queries}` };
}

// A @media prelude for the canvas: width and height features become @container.
// Undefined removes a block that can never match a screen.
export function canvasAtRule(raw: string): AtRuleRewrite | undefined {
  const match = /^(\s*)@media\b([\s\S]*?)(\s*)$/i.exec(raw.replace(/\/\*[\s\S]*?\*\//g, ""));
  if (!match) return { prelude: raw };
  const [, before, queries, after] = match;
  const rewrite = rewriteMedia(queries.trim());
  return rewrite && { prelude: `${before}${rewrite.prelude}${after}`, close: rewrite.close };
}

// A viewport unit after a number, with its small, large or dynamic form.
const VIEWPORT_UNIT = /((?:^|[^\w.-])[+-]?(?:\d*\.)?\d+)[sld]?v(w|h|i|b|min|max)(?![\w-])/gi;

// Viewport units become container units, so they read the canvas size.
export function canvasUnits(value: string): string {
  return value.replace(VIEWPORT_UNIT, (_match, number: string, unit: string) => `${number}cq${unit}`);
}
