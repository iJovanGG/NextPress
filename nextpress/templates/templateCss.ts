import { transform } from "lightningcss";
import type { CanvasNode } from "NextPress/documents/tree";
import type { StyleMap } from "NextPress/documents/styleMap";
import { pageCss } from "NextPress/page-builder/element-settings/pageCss";
import { contentNodes } from "NextPress/page-builder/pageStylesheet";

// Minified, so the same text serves a stored file and an inline style tag.
export function templateCss(content: CanvasNode[], styles: StyleMap): string {
  const css = pageCss(styles, contentNodes(content));
  if (!css) return "";
  return transform({ filename: "template.css", code: Buffer.from(css), minify: true }).code.toString();
}
