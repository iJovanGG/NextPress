import {
  transform,
  type ContainerCondition,
  type MediaCondition,
  type MediaQuery,
  type ReturnedRule,
  type Selector,
} from "lightningcss";
import { canvasScoped } from "NextPress/components/input-controls/canvasScope";
import { withHttps } from "NextPress/helpers/url";

// Changes a page stylesheet for the builder canvas, which is a query container
// inside the cpanel: width and height queries and viewport units read the
// canvas, and the rules reach only the canvas content. Server only, because
// lightningcss is a native binary.

// Part of each cache key. Change it by hand when the conversion rules change,
// so the builder converts every stylesheet again.
export const CONVERTER_VERSION = "5";

const SIZE_FEATURES = new Set(["width", "height", "aspect-ratio", "orientation"]);

const CONTAINER_UNITS: Record<string, string> = { w: "cqw", h: "cqh", i: "cqi", b: "cqb", min: "cqmin", max: "cqmax" };

// "vw", "svw", "lvw" and "dvw" all give "cqw".
const VIEWPORT_UNIT = /^[sld]?v(w|h|i|b|min|max)$/;

type MediaRuleValue = Extract<ReturnedRule, { type: "media" }>["value"];
type Rules = MediaRuleValue["rules"];

function featureName(condition: MediaCondition & { type: "feature" }): string {
  return String(condition.value.name).replace(/^(min|max)-/, "");
}

// Whether every feature of the condition is a size feature. A condition that
// lightningcss does not know has none.
function sizeOnly(condition: MediaCondition): boolean {
  if (condition.type === "feature") return SIZE_FEATURES.has(featureName(condition));
  if (condition.type === "not") return sizeOnly(condition.value);
  return condition.type === "operation" && condition.conditions.every(sizeOnly);
}

// Whether the condition has no size feature.
function withoutSize(condition: MediaCondition): boolean {
  if (condition.type === "feature") return !SIZE_FEATURES.has(featureName(condition));
  if (condition.type === "not") return withoutSize(condition.value);
  return condition.type === "unknown" || condition.conditions.every(withoutSize);
}

// The same tree: the two condition types differ only in their feature ids.
// Expects a condition that sizeOnly accepts.
function toContainer(condition: MediaCondition): ContainerCondition {
  if (condition.type === "not") return { type: "not", value: toContainer(condition.value) };
  if (condition.type === "operation") {
    return { type: "operation", operator: condition.operator, conditions: condition.conditions.map(toContainer) };
  }
  return condition as ContainerCondition;
}

function joined(conditions: MediaCondition[], operator: "and" | "or"): MediaCondition {
  return conditions.length === 1 ? conditions[0] : { type: "operation", operator, conditions };
}

// One query split into what @container can test (`size`) and the media query
// that stays (`media`). At least one of the two is set.
interface Split {
  size?: MediaCondition;
  media?: MediaQuery;
}

// "never" for a query that cannot match a screen, "always" for one that
// matches every screen.
function split(query: MediaQuery): Split | "never" | "always" {
  const screen = query.mediaType === "all" || query.mediaType === "screen";
  if (query.qualifier === "not") {
    // "not print" is true on every screen. "not screen and (…)" cannot be split.
    return screen ? { media: query } : "always";
  }
  if (!screen) return "never";

  const condition = query.condition;
  if (!condition) return "always";
  const media = (part: MediaCondition): MediaQuery => ({ mediaType: "all", condition: part });
  if (sizeOnly(condition)) return { size: condition };
  if (withoutSize(condition)) return { media: media(condition) };

  const parts = condition.type === "operation" && condition.operator === "and" ? condition.conditions : [condition];
  const size = parts.filter(sizeOnly);
  // A mixed "or" or "not" cannot be split, so it stays @media.
  if (size.length === 0) return { media: media(condition) };
  return { size: joined(size, "and"), media: media(joined(parts.filter((part) => !sizeOnly(part)), "and")) };
}

type Loc = MediaRuleValue["loc"];

function mediaRule(mediaQueries: MediaQuery[], rules: Rules, loc: Loc): ReturnedRule {
  return { type: "media", value: { query: { mediaQueries }, rules, loc } };
}

function containerRule(condition: MediaCondition, rules: Rules, loc: Loc): ReturnedRule {
  return { type: "container", value: { condition: toContainer(condition), rules, loc } } as ReturnedRule;
}

// A @container inside a @media when the query has both parts.
function wrapped({ size, media }: Split, rules: Rules, loc: Loc): ReturnedRule {
  const inner = size ? containerRule(size, rules, loc) : undefined;
  if (!media) return inner!;
  return mediaRule([media], inner ? ([inner] as Rules) : rules, loc);
}

// lightningcss gives an empty option of a var() reference as null (`from`,
// `fallback`) but cannot read null back when a visitor returns the rule, so
// those keys go. Changes the tree in place.
function withoutNullOptions(node: unknown): void {
  if (Array.isArray(node)) {
    node.forEach(withoutNullOptions);
    return;
  }
  if (typeof node !== "object" || node === null) return;

  const record = node as Record<string, unknown>;
  if ("ident" in record && record.from === null) delete record.from;
  if ("name" in record && record.fallback === null) delete record.fallback;
  Object.values(record).forEach(withoutNullOptions);
}

// The canvas form of one @media rule: none, its rules as they are, or one
// block for each query that can match a screen.
function convertMedia({ query, rules, loc }: MediaRuleValue): ReturnedRule[] {
  withoutNullOptions(rules);
  // The rule as parsed, so each query has its parts, not a raw text.
  const parts = (query.mediaQueries as MediaQuery[]).map(split).filter((part) => part !== "never");
  if (parts.length === 0) return [];
  if (parts.includes("always")) return rules as ReturnedRule[];

  const splits = parts as Split[];
  if (splits.length > 1 && splits.every((part) => !part.media)) {
    return [containerRule(joined(splits.map((part) => part.size!), "or"), rules, loc)];
  }
  if (splits.length > 1 && splits.every((part) => !part.size)) {
    return [mediaRule(splits.map((part) => part.media!), rules, loc)];
  }
  return splits.map((part) => wrapped(part, rules, loc));
}

function isRoot(component: Selector[number] | undefined): boolean {
  if (!component) return false;
  if (component.type === "type") return component.name === "html" || component.name === "body";
  return component.type === "pseudo-class" && component.kind === "root";
}

// `html`, `body` and `:root` at the start of a selector become the canvas, also
// inside :where() and :is(), where lightningcss does not visit them.
function scopeSelector(selector: Selector): Selector {
  const scoped = selector.map((component) =>
    component.type === "pseudo-class" && (component.kind === "where" || component.kind === "is")
      ? { ...component, selectors: component.selectors.map(scopeSelector) }
      : component
  );
  let index = 0;
  while (isRoot(scoped[index])) {
    index += 1;
    if (scoped[index]?.type === "combinator" && isRoot(scoped[index + 1])) index += 1;
  }
  return index === 0 ? scoped : [{ type: "pseudo-class", kind: "scope" }, ...scoped.slice(index)];
}

// A relative url() from the stylesheet's own URL. A path stays a path.
export function absoluteUrl(url: string, base: string): string {
  if (/^(data:|#)/i.test(url)) return url;
  const origin = "http://nextpress.invalid";
  const resolved = new URL(withHttps(url), new URL(withHttps(base), origin));
  return resolved.origin === origin ? resolved.pathname + resolved.search + resolved.hash : resolved.href;
}

export interface StylesheetSource {
  name: string;
  // The URL the public page loads it from.
  url: string;
  // Where it was read from, for the warnings.
  file: string;
}

export function canvasStylesheetCss(css: string, source: StylesheetSource): string {
  const warn = (message: string, line?: number) =>
    console.warn(`[nextpress] stylesheet "${source.name}": ${message} (${source.file}${line ? `:${line}` : ""})`);

  const { code, warnings } = transform({
    filename: source.file,
    code: Buffer.from(css),
    errorRecovery: true,
    visitor: {
      Rule: {
        media: (rule) => convertMedia(rule.value),
      },
      Selector: scopeSelector,
      Length: (length) => {
        const unit = VIEWPORT_UNIT.exec(length.unit)?.[1];
        return unit ? { unit: CONTAINER_UNITS[unit] as typeof length.unit, value: length.value } : length;
      },
      Url: (url) => ({ ...url, url: absoluteUrl(url.url, source.url) }),
    },
  });

  for (const warning of warnings) warn(warning.message, warning.loc.line);
  return canvasScoped(code.toString().trim());
}
