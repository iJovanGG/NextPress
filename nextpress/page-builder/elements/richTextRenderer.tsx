import { createElement, Fragment, type ReactNode } from "react";
import Link from "next/link";
import { RICHTEXT_TAGS, ALIGN_CLASSES } from "NextPress/components/input-controls/richtext";

// The stored value was already sanitized on save, so this is a second, structural
// barrier: the markup becomes real React elements, never dangerouslySetInnerHTML.
const ALLOWED: ReadonlySet<string> = new Set(RICHTEXT_TAGS);

// A value stored before the sanitizer normalized these still holds the
// presentational tags, so they are mapped rather than unwrapped.
const TAG_ALIASES: Record<string, string> = {
  b: "strong",
  i: "em",
  strike: "s",
  del: "s",
};

const SAFE_HREF = /^(\/|https?:\/\/|mailto:|tel:|#)/i;

export interface RichNode {
  tag: string;
  attrs?: Record<string, string>;
  children?: (RichNode | string)[];
}

function alignClass(className: string | undefined): string | undefined {
  return className?.split(/\s+/).find((name) => (ALIGN_CLASSES as readonly string[]).includes(name));
}

function toReact(node: RichNode | string, key: number): ReactNode {
  if (typeof node === "string") return node;

  const tag = TAG_ALIASES[node.tag] ?? node.tag;
  const children = (node.children ?? []).map(toReact);

  // An unknown tag is unwrapped rather than dropped, so its text survives.
  if (!ALLOWED.has(tag)) return <Fragment key={key}>{children}</Fragment>;

  if (tag === "br") return <br key={key} />;

  if (tag === "a") {
    const href = node.attrs?.href ?? "";
    if (!SAFE_HREF.test(href)) return <Fragment key={key}>{children}</Fragment>;

    // An internal link routes through next/link; a raw <a> would reload the page.
    if (href.startsWith("/")) {
      return (
        <Link key={key} href={href}>
          {children}
        </Link>
      );
    }

    return (
      <a key={key} href={href} rel="noopener noreferrer" target={href.startsWith("#") ? undefined : "_blank"}>
        {children}
      </a>
    );
  }

  return createElement(tag, { key, className: alignClass(node.attrs?.class) }, ...children);
}

// A string is a value saved before the tree format; it renders as plain text.
function richTextNodes(raw: unknown): (RichNode | string)[] {
  if (Array.isArray(raw)) return raw as (RichNode | string)[];
  return typeof raw === "string" && raw !== "" ? [raw.replace(/<[^>]*>/g, "")] : [];
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function toHtml(node: RichNode | string): string {
  if (typeof node === "string") return escapeHtml(node);

  const tag = TAG_ALIASES[node.tag] ?? node.tag;
  const children = (node.children ?? []).map(toHtml).join("");

  if (!ALLOWED.has(tag)) return children;
  if (tag === "br") return "<br>";

  if (tag === "a") {
    const href = node.attrs?.href ?? "";
    if (!SAFE_HREF.test(href)) return children;
    const external = href.startsWith("/")
      ? ""
      : ` rel="noopener noreferrer"${href.startsWith("#") ? "" : ' target="_blank"'}`;
    return `<a href="${escapeHtml(href)}"${external}>${children}</a>`;
  }

  const align = alignClass(node.attrs?.class);
  return `<${tag}${align ? ` class="${align}"` : ""}>${children}</${tag}>`;
}

// The same tree as renderRichText, as a string for structured data.
export function richTextHtml(raw: unknown): string {
  return richTextNodes(raw).map(toHtml).join("");
}

// The stored value is a node tree, so the same data renders identically on the
// server and in the browser.
export function renderRichText(raw: unknown): ReactNode {
  return richTextNodes(raw).map(toReact);
}
