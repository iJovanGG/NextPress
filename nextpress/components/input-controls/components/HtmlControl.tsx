"use client";

import { html } from "@codemirror/lang-html";
import { HighlightStyle } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import CodeEditor from "./CodeEditor";
import type { HtmlControlConfig } from "../types";

// Mid tones, readable on the light and the dark cpanel background.
const htmlColours = HighlightStyle.define([
  { tag: tags.tagName, color: "var(--color-primary)" },
  { tag: tags.attributeName, color: "var(--color-warning-600)" },
  { tag: tags.attributeValue, color: "var(--color-success-600)" },
  { tag: [tags.angleBracket, tags.documentMeta, tags.processingInstruction], color: "var(--color-gray-500)" },
  { tag: tags.blockComment, color: "var(--color-gray-500)", fontStyle: "italic" },
  { tag: tags.character, color: "#9333ea" },
  { tag: tags.invalid, textDecoration: "underline wavy var(--color-error-600)" },
]);

const extensions = html();

export default function HtmlControl(config: HtmlControlConfig) {
  return <CodeEditor {...config} extensions={extensions} colours={htmlColours} />;
}
