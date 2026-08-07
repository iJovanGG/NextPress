// The @import statements at the top of a stylesheet, read from the text.
// lightningcss is no help here: its import rule loses an anonymous `layer`.

// Each part as written, or "".
export interface CssImport {
  url: string;
  layer: string;
  supports: string;
  media: string;
  // The @layer statements between the previous @import and this one.
  layerStatements: string;
}

export interface LeadingImports {
  imports: CssImport[];
  // The CSS without the @import and @charset statements and the @layer statements
  // before an @import, with the same line numbers.
  rest: string;
}

function skipToken(css: string, at: number): number {
  const char = css[at];
  if (char === '"' || char === "'") {
    let index = at + 1;
    while (index < css.length && css[index] !== char) index += css[index] === "\\" ? 2 : 1;
    return index + 1;
  }
  if (css.startsWith("/*", at)) {
    const end = css.indexOf("*/", at + 2);
    return end === -1 ? css.length : end + 2;
  }
  if (char === "(") {
    let index = at + 1;
    while (index < css.length && css[index] !== ")") index = skipToken(css, index);
    return index + 1;
  }
  return at + 1;
}

function statementEnd(css: string, at: number): number {
  let index = at;
  while (index < css.length && css[index] !== ";" && css[index] !== "{") index = skipToken(css, index);
  return index;
}

function skipSpace(css: string, at: number): number {
  let index = at;
  while (index < css.length && (/\s/.test(css[index]) || css.startsWith("/*", index))) index = skipToken(css, index);
  return index;
}

function group(prelude: string, name: string): string {
  if (!prelude.toLowerCase().startsWith(`${name}(`)) return "";
  return prelude.slice(0, skipToken(prelude, name.length));
}

function parseImport(statement: string): Omit<CssImport, "layerStatements"> | undefined {
  let prelude = statement
    .replace(/^@import/i, "")
    .replace(/;$/, "")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .trim();
  const url = /^(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)|"([^"]*)"|'([^']*)')/i.exec(prelude);
  if (!url) return undefined;
  prelude = prelude.slice(url[0].length).trim();

  let layer = group(prelude, "layer");
  if (!layer && /^layer(\s|$)/i.test(prelude)) layer = "layer";
  prelude = prelude.slice(layer.length).trim();
  const supports = group(prelude, "supports");
  prelude = prelude.slice(supports.length).trim();

  return { url: url.slice(1).find((part) => part !== undefined)!, layer, supports, media: prelude };
}

// A statement becomes its own line breaks, so the lines of the rest stay.
const blanked = (text: string) => text.replace(/[^\n]/g, "");

const STATEMENT = /@(import|charset|layer)\b/iy;

export function leadingImports(css: string): LeadingImports {
  const imports: CssImport[] = [];
  const rest: string[] = [];
  // The places in `rest` of the @layer statements since the last @import.
  let layers: number[] = [];
  let index = 0;
  for (;;) {
    const start = skipSpace(css, index);
    rest.push(css.slice(index, start));
    index = start;
    STATEMENT.lastIndex = index;
    const keyword = STATEMENT.exec(css)?.[1].toLowerCase();
    if (!keyword) break;
    const end = statementEnd(css, index);
    // A @layer block ends the statements that may come before an @import.
    if (css[end] === "{") break;
    const statement = css.slice(index, end + 1);
    index = end + 1;
    if (keyword === "layer") {
      layers.push(rest.length);
      rest.push(statement);
      continue;
    }
    rest.push(blanked(statement));
    const parsed = keyword === "import" ? parseImport(statement) : undefined;
    if (!parsed) continue;
    imports.push({ ...parsed, layerStatements: layers.map((at) => rest[at]).join("\n") });
    for (const at of layers) rest[at] = blanked(rest[at]);
    layers = [];
  }
  return { imports, rest: rest.join("") + css.slice(index) };
}
