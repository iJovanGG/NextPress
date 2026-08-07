import { BUILDER_UI } from "NextPress/components/input-controls/canvasScope";

const KEPT_ATTRIBUTES = new Set(["class", "id", "href", "src", "alt", "type", "style"]);
const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const TEXT_LIMIT = 80;
const HTML_LIMIT = 6000;

const escapeText = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeAttribute = (value: string) => escapeText(value).replaceAll('"', "&quot;");

function textOf(text: string): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  return escapeText(collapsed.length > TEXT_LIMIT ? `${collapsed.slice(0, TEXT_LIMIT)}[...text...]` : collapsed);
}

function simplify(element: Element, aliasOfClass: (cssClass: string) => string | undefined): string {
  if (element.hasAttribute(BUILDER_UI)) return "";

  const tag = element.tagName.toLowerCase();
  const attributes: string[] = [];
  let node: string | undefined;
  for (const { name, value } of Array.from(element.attributes)) {
    if (!KEPT_ATTRIBUTES.has(name)) continue;
    if (name !== "class") {
      attributes.push(`${name}="${escapeAttribute(value)}"`);
      continue;
    }
    const kept: string[] = [];
    for (const token of value.split(/\s+/).filter(Boolean)) {
      const alias = aliasOfClass(token);
      if (alias) node = alias;
      else kept.push(token);
    }
    if (kept.length > 0) attributes.push(`class="${escapeAttribute(kept.join(" "))}"`);
  }
  if (node) attributes.push(`node="${node}"`);

  const open = `<${tag}${attributes.map((attribute) => ` ${attribute}`).join("")}>`;
  if (tag === "svg") return `${open}[...svg...]</svg>`;
  if (VOID_TAGS.has(tag)) return open;

  const inner = Array.from(element.childNodes)
    .map((child) => {
      if (child.nodeType === 3) return textOf(child.textContent ?? "");
      return child.nodeType === 1 ? simplify(child as Element, aliasOfClass) : "";
    })
    .join("");
  return `${open}${inner}</${tag}>`;
}

// The HTML of a node box without what the model cannot use. A node box shows
// its alias as `node="nN"`, which `aliasOfClass` finds from its node class.
export function simplifyHtml(box: Element, aliasOfClass: (cssClass: string) => string | undefined): string {
  const html = simplify(box, aliasOfClass);
  return html.length > HTML_LIMIT ? `${html.slice(0, HTML_LIMIT)}[cut]` : html;
}
