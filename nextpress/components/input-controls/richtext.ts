// Shared allow-list for rich text. The control sanitizes before storing and the
// element parses before rendering, so both need the same rules -- a tag the
// control lets through but the element drops would silently lose an author's
// formatting.

export const RICHTEXT_TAGS = [
  "p",
  "h2",
  "h3",
  "h4",
  "br",
  "strong",
  "em",
  "u",
  "s",
  "ul",
  "ol",
  "li",
  "a",
  "blockquote",
] as const;

export type RichTextTag = (typeof RICHTEXT_TAGS)[number];

// Only these survive sanitizing. `style` is deliberately absent: inline styles
// fight the Style tab's own controls and are the main thing a sanitizer exists
// to strip. Alignment travels as a class instead.
const ALLOWED_ATTRIBUTES: Record<string, readonly string[]> = {
  a: ["href", "target", "rel"],
  p: ["class"],
  h2: ["class"],
  h3: ["class"],
  h4: ["class"],
  li: ["class"],
  blockquote: ["class"],
};

export const ALIGN_CLASSES = [
  "np-align-left",
  "np-align-center",
  "np-align-right",
  "np-align-justify",
] as const;

// Same rule the testplugin href setting uses. Anything else -- javascript:,
// data:, vbscript: -- is refused rather than rewritten.
const SAFE_HREF = /^(\/|https?:\/\/|mailto:|tel:|#)/i;

export function isSafeHref(href: string): boolean {
  return SAFE_HREF.test(href.trim());
}

export function isInternalHref(href: string): boolean {
  return href.startsWith("/");
}

function sanitizeClass(value: string): string | undefined {
  const kept = value
    .split(/\s+/)
    .filter((name) => (ALIGN_CLASSES as readonly string[]).includes(name));
  return kept.length ? kept.join(" ") : undefined;
}

// execCommand emits the presentational tags, which are not on the allow-list --
// without this they would be unwrapped and the formatting silently lost.
const TAG_ALIASES: Record<string, RichTextTag> = {
  b: "strong",
  i: "em",
  strike: "s",
  del: "s",
  div: "p",
};

// Unwrapping keeps a disallowed tag's text, which is right for <span>/<font>
// from a paste -- but these tags' contents are code, never prose, so they are
// dropped whole rather than surfaced as literal text.
const DROP_WITH_CONTENT = new Set(["script", "style", "template", "noscript"]);

function sanitizeElement(element: Element, doc: Document): Node[] {
  const rawTag = element.tagName.toLowerCase();
  const tag = TAG_ALIASES[rawTag] ?? rawTag;

  if (DROP_WITH_CONTENT.has(rawTag)) return [];

  const children = Array.from(element.childNodes).flatMap((child) =>
    sanitizeNode(child, doc)
  );

  // A disallowed tag is unwrapped, not dropped: pasting from Word wraps text in
  // <span>/<font>, and deleting those would delete the text with them.
  if (!(RICHTEXT_TAGS as readonly string[]).includes(tag)) {
    return children;
  }

  const clean = doc.createElement(tag);
  const allowed = ALLOWED_ATTRIBUTES[tag] ?? [];

  for (const name of allowed) {
    const attribute = element.getAttribute(name);
    if (attribute === null) continue;

    if (name === "href") {
      if (!isSafeHref(attribute)) continue;
      clean.setAttribute("href", attribute.trim());
      continue;
    }

    if (name === "class") {
      const kept = sanitizeClass(attribute);
      if (kept) clean.setAttribute("class", kept);
      continue;
    }

    clean.setAttribute(name, attribute);
  }

  // An external link always gets rel, whatever the pasted markup claimed.
  if (tag === "a") {
    const href = clean.getAttribute("href");
    if (!href) return children;
    if (!isInternalHref(href) && !href.startsWith("#")) {
      clean.setAttribute("rel", "noopener noreferrer");
    } else {
      clean.removeAttribute("target");
      clean.removeAttribute("rel");
    }
  }

  for (const child of children) clean.appendChild(child);
  return [clean];
}

function sanitizeNode(node: Node, doc: Document): Node[] {
  if (node.nodeType === Node.TEXT_NODE) {
    return [doc.createTextNode(node.textContent ?? "")];
  }
  if (node.nodeType === Node.ELEMENT_NODE) {
    return sanitizeElement(node as Element, doc);
  }
  // Comments, CDATA, processing instructions: dropped entirely.
  return [];
}

// Browser-only: uses DOMParser, so the control calls this, not the server.
// Sanitizing happens on save (see BACKLOG.md) -- the stored value is already
// clean, and the element parses rather than injecting it.
export function sanitizeRichText(html: string): string {
  const doc = new DOMParser().parseFromString(
    `<body>${html}</body>`,
    "text/html"
  );
  const out = doc.createElement("div");
  for (const node of Array.from(doc.body.childNodes)) {
    for (const clean of sanitizeNode(node, doc)) out.appendChild(clean);
  }
  return out.innerHTML;
}

export function richTextToPlainText(html: string): string {
  const doc = new DOMParser().parseFromString(
    `<body>${html}</body>`,
    "text/html"
  );
  return doc.body.textContent ?? "";
}

// ---------------------------------------------------------------------------
// Tree format
//
// The stored value is a node tree, not an HTML string. The string form was a
// lossy waypoint: it had to be re-tokenized on every render, and an embedded
// client element would have needed a placeholder convention that survived
// sanitizing. A tree carries an element as an ordinary node with its settings
// as nested JSON -- no escaping, no second parser.

export interface RichTextElementNode {
  tag: string;
  attrs?: Record<string, string>;
  children?: RichTextNode[];
}

export type RichTextNode = RichTextElementNode | string;

// Walks the editor's DOM straight into the tree, applying the same allow-list,
// aliases and href rules the string sanitizer used. Replaces the old
// innerHTML -> DOMParser -> serialize round trip with one pass.
function nodeToTree(node: Node): RichTextNode[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? "";
    return text ? [text] : [];
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return [];

  const element = node as Element;
  const rawTag = element.tagName.toLowerCase();

  if (DROP_WITH_CONTENT.has(rawTag)) return [];

  const tag = TAG_ALIASES[rawTag] ?? rawTag;
  const children = Array.from(element.childNodes).flatMap(nodeToTree);

  // A disallowed tag is unwrapped, not dropped, so pasted text survives.
  if (!(RICHTEXT_TAGS as readonly string[]).includes(tag)) return children;

  const attrs: Record<string, string> = {};

  if (tag === "a") {
    const href = element.getAttribute("href") ?? "";
    if (!isSafeHref(href)) return children;

    attrs.href = href.trim();
    if (!isInternalHref(attrs.href) && !attrs.href.startsWith("#")) {
      attrs.rel = "noopener noreferrer";
    }
  }

  const className = sanitizeClass(element.getAttribute("class") ?? "");
  if (className) attrs.class = className;

  const result: RichTextElementNode = { tag };
  if (Object.keys(attrs).length) result.attrs = attrs;
  if (children.length) result.children = children;

  return [result];
}

export function domToRichText(root: HTMLElement): RichTextNode[] {
  return Array.from(root.childNodes).flatMap(nodeToTree);
}

// Only used to write the tree back into the contentEditable surface, which
// speaks DOM. Never stored.
export function richTextToHtml(nodes: RichTextNode[]): string {
  return nodes.map(nodeToHtml).join("");
}

function escapeText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const VOID_TAGS = new Set(["br"]);

function nodeToHtml(node: RichTextNode): string {
  if (typeof node === "string") return escapeText(node);

  const attrs = Object.entries(node.attrs ?? {})
    .map(([name, value]) => ` ${name}="${escapeText(value).replace(/"/g, "&quot;")}"`)
    .join("");

  if (VOID_TAGS.has(node.tag)) return `<${node.tag}${attrs}>`;

  const children = (node.children ?? []).map(nodeToHtml).join("");
  return `<${node.tag}${attrs}>${children}</${node.tag}>`;
}

export function richTextNodesToPlainText(nodes: RichTextNode[]): string {
  return nodes
    .map((node) =>
      typeof node === "string"
        ? node
        : richTextNodesToPlainText(node.children ?? [])
    )
    .join("");
}

// Existing documents hold an HTML string; new ones hold an array. There is no
// version field, so the shape itself is the discriminator.
export function coerceRichText(value: unknown): RichTextNode[] {
  if (Array.isArray(value)) return value as RichTextNode[];
  if (typeof value !== "string" || value === "") return [];

  if (typeof DOMParser === "undefined") return [value];

  const doc = new DOMParser().parseFromString(`<body>${value}</body>`, "text/html");
  return domToRichText(doc.body);
}
