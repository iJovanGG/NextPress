import type { CanvasFilterContext } from "./filterContext";

export interface Suggestion {
  key: string;
  type: string;
  // Replaces the text from `Suggestions.from` up to the caret.
  insert: string;
}

export interface Suggestions {
  from: number;
  items: Suggestion[];
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const MEMBER_PATH =
  /([A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*|\[(?:"[^"]*"|'[^']*'|\d+)\])*)(\?\.|\.)([\w$]*)$/;
const SEGMENT = /\??\.([A-Za-z_$][\w$]*)|\[(?:"([^"]*)"|'([^']*)'|(\d+))\]|^([A-Za-z_$][\w$]*)/g;
const TOP_LEVEL_WORD = /(?:^|[^\w$.])([A-Za-z_$][\w$]*)$/;

// What `user` looks like for a signed-in request, so its keys show when signed out.
const USER_SHAPE = { userId: "", role: "", caps: [] as string[] };

// The page keys that are absent when they have no value, so they list on every page.
const PAGE_OPTIONAL_KEYS = { templateName: "", specialType: "" };

function typeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function segments(path: string): string[] {
  return [...path.matchAll(SEGMENT)].map((match) => match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5]);
}

// The object at `path`, and whether it stands in for a `user` that the context lacks.
function resolve(path: string, context: CanvasFilterContext): { value: unknown; absent: boolean } {
  let value: unknown = context;
  let absent = false;

  for (const [index, name] of segments(path).entries()) {
    if (!isObject(value) || !Object.hasOwn(value, name)) {
      if (index === 0 && name === "user") {
        value = USER_SHAPE;
        absent = true;
        continue;
      }
      return { value: undefined, absent: false };
    }
    value = value[name];
  }

  return { value, absent };
}

function keyText(key: string, separator: string): string {
  if (IDENTIFIER.test(key)) return `${separator}${key}`;
  return `${separator === "?." ? "?." : ""}[${JSON.stringify(key)}]`;
}

export function suggestKeys(text: string, caret: number, context: CanvasFilterContext): Suggestions | undefined {
  const before = text.slice(0, caret);
  const member = MEMBER_PATH.exec(before);

  if (member) {
    const [, path, separator, typed] = member;
    const { value, absent } = resolve(path, context);
    if (!isObject(value)) return undefined;

    const keysOf = path === "page" ? { ...PAGE_OPTIONAL_KEYS, ...value } : value;
    const insertSeparator = absent ? "?." : separator;
    const items = Object.keys(keysOf)
      .filter((key) => key.toLowerCase().startsWith(typed.toLowerCase()))
      .map((key) => ({ key, type: typeOf(keysOf[key]), insert: keyText(key, insertSeparator) }));

    return items.length ? { from: caret - typed.length - separator.length, items } : undefined;
  }

  const word = TOP_LEVEL_WORD.exec(before)?.[1];
  if (!word) return undefined;

  const keys = Object.keys(context);
  if (!keys.includes("user")) keys.push("user");
  const items = keys
    .filter((key) => key.toLowerCase().startsWith(word.toLowerCase()))
    .map((key) => ({ key, type: "object", insert: key }));

  return items.length ? { from: caret - word.length, items } : undefined;
}
