"use client";

import { html } from "@codemirror/lang-html";
import { HighlightStyle } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { sanitizeSvg } from "NextPress/sanitize/markup";
import CodeEditor from "./CodeEditor";
import type { SvgControlConfig } from "../types";

// Mid tones, readable on the light and the dark cpanel background.
const svgColours = HighlightStyle.define([
  { tag: tags.tagName, color: "var(--color-primary)" },
  { tag: tags.attributeName, color: "var(--color-warning-600)" },
  { tag: tags.attributeValue, color: "var(--color-success-600)" },
  { tag: [tags.angleBracket, tags.documentMeta, tags.processingInstruction], color: "var(--color-gray-500)" },
  { tag: tags.blockComment, color: "var(--color-gray-500)", fontStyle: "italic" },
  { tag: tags.invalid, textDecoration: "underline wavy var(--color-error-600)" },
]);

// Wrapped: the control sits in the narrow builder panel.
const extensions = [html(), EditorView.lineWrapping];

export default function SvgControl(config: SvgControlConfig) {
  return <CodeEditor {...config} extensions={extensions} colours={svgColours} pasteFilter={sanitizeSvg} />;
}
