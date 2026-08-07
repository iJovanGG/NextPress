// No "use client": the validator and the page stylesheet use it on the server.

export interface ScannedCss {
  css: string;
  // Why the text cannot go into a shared stylesheet.
  problem?: string;
}

// What an at-rule block becomes: a new prelude, and text to write after its `}`.
export interface AtRuleRewrite {
  prelude: string;
  close?: string;
}

export interface ScanCssOptions {
  // Rewrites each rule prelude (the text before a `{`), but not a @keyframes step.
  selector?: (prelude: string) => string;
  // Rewrites each at-rule prelude outside @keyframes. Undefined removes the block.
  atRule?: (prelude: string) => AtRuleRewrite | undefined;
  // Rewrites the text of a declaration value. It never gets a string or a comment.
  value?: (text: string) => string;
  // When set, each selector that is not nested in a rule must begin with it.
  scopeKeyword?: string;
}

// At-rules whose blocks hold ordinary rules, so their selectors are checked
// like top-level ones. Others (@keyframes, @font-face) hold no selectors.
const GROUPING_AT_RULES = new Set(["media", "supports", "container", "layer", "scope"]);

interface Block {
  // Whether its selectors must begin with the keyword.
  scoped: boolean;
  keyframes: boolean;
  removed: boolean;
  close: string;
}

// Text before a `{`, `;` or `}`. A string, a comment or an escape is raw, so a
// callback does not change it.
type Pending = { text: string; raw: boolean }[];

const textOf = (pending: Pending) => pending.map((part) => part.text).join("");

// The declaration with `value` on the plain text after its first colon.
function rewriteDeclaration(pending: Pending, value: (text: string) => string): string {
  let inValue = false;
  return pending
    .map(({ text, raw }) => {
      if (raw) return text;
      if (inValue) return value(text);
      const colon = text.indexOf(":");
      if (colon < 0) return text;
      inValue = true;
      return text.slice(0, colon + 1) + value(text.slice(colon + 1));
    })
    .join("");
}

const withoutComments = (part: string) => part.replace(/\/\*[\s\S]*?\*\//g, "").trim();

// The selectors of a list, split on the commas that are not inside (), [] or
// quotes.
function selectorList(prelude: string): string[] {
  const parts: string[] = [];
  let current = "";
  let depth = 0;
  let quote: string | undefined;

  for (let index = 0; index < prelude.length; index += 1) {
    const char = prelude[index];
    if (quote) {
      if (char === "\\") {
        current += char + (prelude[index + 1] ?? "");
        index += 1;
        continue;
      }
      if (char === quote) quote = undefined;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "(" || char === "[") {
      depth += 1;
    } else if (char === ")" || char === "]") {
      depth -= 1;
    } else if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }

  return [...parts, current.trim()];
}

// Walks author CSS. Strings and comments are copied as they are. CSS that could
// change the rules after it in a shared stylesheet is refused: an open block,
// string or comment, a stray `}`, a declaration outside a rule, `</style`, and,
// with a scope keyword, a selector that does not begin with it.
export function scanCss(
  text: string,
  { selector, atRule, value, scopeKeyword }: ScanCssOptions = {}
): ScannedCss {
  if (/<\/style/i.test(text)) return { css: "", problem: "CSS must not contain </style" };

  const example = `${scopeKeyword ?? "a"} { color: red; }`;
  const scoped = scopeKeyword ? new RegExp(`^${scopeKeyword}(?![\\w-])`) : undefined;

  let css = "";
  let pending: Pending = [];
  const blocks: Block[] = [];
  let index = 0;

  const fail = (problem: string): ScannedCss => ({ css: "", problem });
  const parent = (): Block | undefined => blocks[blocks.length - 1];
  const mustScope = () => parent()?.scoped ?? true;
  // A removed block is still checked, but nothing in it is written.
  const write = (part: string) => {
    if (!parent()?.removed) css += part;
  };
  const add = (part: string, raw = false) => {
    const last = pending[pending.length - 1];
    if (last && last.raw === raw) last.text += part;
    else pending.push({ text: part, raw });
  };
  // A declaration, or the whitespace before a `}`.
  const declaration = () =>
    value && blocks.length > 0 ? rewriteDeclaration(pending, value) : textOf(pending);

  while (index < text.length) {
    const char = text[index];

    if (char === "/" && text[index + 1] === "*") {
      const end = text.indexOf("*/", index + 2);
      if (end < 0) return fail("A comment is not closed");
      add(text.slice(index, end + 2), true);
      index = end + 2;
      continue;
    }

    if (char === '"' || char === "'") {
      let end = index + 1;
      while (end < text.length && text[end] !== char) {
        if (text[end] === "\n") return fail("A string is not closed");
        end += text[end] === "\\" ? 2 : 1;
      }
      if (end >= text.length) return fail("A string is not closed");
      add(text.slice(index, end + 1), true);
      index = end + 1;
      continue;
    }

    if (char === "\\") {
      add(text.slice(index, index + 2), true);
      index += 2;
      continue;
    }

    if (char === "{") {
      const raw = textOf(pending);
      const prelude = withoutComments(raw);
      const keyframes = parent()?.keyframes ?? false;
      const removed = parent()?.removed ?? false;
      if (prelude.startsWith("@")) {
        const name = /^@([\w-]+)/.exec(prelude)?.[1].toLowerCase() ?? "";
        const rewrite = atRule && !keyframes ? atRule(raw) : { prelude: raw };
        write(rewrite?.prelude ?? "");
        blocks.push({
          scoped: mustScope() && GROUPING_AT_RULES.has(name),
          keyframes: keyframes || name.endsWith("keyframes"),
          removed: removed || rewrite === undefined,
          close: rewrite?.close ?? "",
        });
      } else {
        if (scoped && mustScope() && !selectorList(prelude).every((part) => scoped.test(part))) {
          return fail(`Each selector must begin with ${scopeKeyword}, for example: ${scopeKeyword}:hover { }`);
        }
        write(selector && !keyframes ? selector(raw) : raw);
        // A nested rule is relative to its parent, so it is already scoped.
        blocks.push({ scoped: false, keyframes, removed, close: "" });
      }
      write("{");
      pending = [];
    } else if (char === "}") {
      if (blocks.length === 0) return fail("A } has no matching {");
      write(declaration() + "}");
      const closed = blocks.pop()!;
      write(closed.removed ? "" : closed.close);
      pending = [];
    } else if (char === ";") {
      // At the top level only an at-rule such as @import ends with ;.
      if (blocks.length === 0 && !withoutComments(textOf(pending)).startsWith("@")) {
        return fail(`Put declarations inside a rule, for example: ${example}`);
      }
      write(declaration() + ";");
      pending = [];
    } else {
      add(char);
    }
    index += 1;
  }

  if (blocks.length > 0) return fail("A { is not closed");
  const rest = textOf(pending);
  if (withoutComments(rest) !== "") return fail(`Put declarations inside a rule, for example: ${example}`);

  return { css: css + rest };
}
