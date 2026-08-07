"use client";

import { css } from "@codemirror/lang-css";
import { HighlightStyle } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import CodeEditor from "./CodeEditor";
import type { CssControlConfig } from "../types";

// Mid tones, readable on the light and the dark cpanel background.
const cssColours = HighlightStyle.define([
  { tag: [tags.tagName, tags.className, tags.labelName, tags.definitionKeyword], color: "var(--color-primary)" },
  { tag: tags.propertyName, color: "var(--color-warning-600)" },
  { tag: [tags.number, tags.unit, tags.string, tags.atom, tags.color, tags.keyword], color: "var(--color-success-600)" },
  { tag: [tags.punctuation, tags.bracket, tags.operator], color: "var(--color-gray-500)" },
  { tag: [tags.comment, tags.blockComment], color: "var(--color-gray-500)", fontStyle: "italic" },
  { tag: tags.invalid, textDecoration: "underline wavy var(--color-error-600)" },
]);

// Wrapped: the control sits in the narrow builder panel.
const extensions = [css(), EditorView.lineWrapping];

export default function CssControl(config: CssControlConfig) {
  return <CodeEditor {...config} extensions={extensions} colours={cssColours} />;
}
