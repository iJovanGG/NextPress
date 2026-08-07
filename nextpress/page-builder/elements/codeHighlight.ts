import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import csharp from "highlight.js/lib/languages/csharp";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import go from "highlight.js/lib/languages/go";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import php from "highlight.js/lib/languages/php";
import python from "highlight.js/lib/languages/python";
import ruby from "highlight.js/lib/languages/ruby";
import rust from "highlight.js/lib/languages/rust";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import type { CoreDataLoader } from "NextPress/page-builder/registry/types";
import { CODE_LANGUAGES } from "./codeBlock";

hljs.registerLanguage("bash", bash);
hljs.registerLanguage("c", c);
hljs.registerLanguage("cpp", cpp);
hljs.registerLanguage("csharp", csharp);
hljs.registerLanguage("css", css);
hljs.registerLanguage("diff", diff);
hljs.registerLanguage("go", go);
hljs.registerLanguage("java", java);
hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("json", json);
hljs.registerLanguage("markdown", markdown);
hljs.registerLanguage("php", php);
hljs.registerLanguage("python", python);
hljs.registerLanguage("ruby", ruby);
hljs.registerLanguage("rust", rust);
hljs.registerLanguage("sql", sql);
hljs.registerLanguage("typescript", typescript);
hljs.registerLanguage("xml", xml);
hljs.registerLanguage("yaml", yaml);

export interface CodeData {
  // One safe HTML string per line: the text is escaped, and the tokens are spans.
  lines: string[];
}

// The highlighter names the HTML language "xml".
const HIGHLIGHTER_NAME: Record<string, string> = { html: "xml" };

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
}

// A stored value is not revalidated on read, so a name outside the list is plain text.
function languageOf(raw: unknown): string {
  const known = CODE_LANGUAGES.find((language) => language.value === raw);
  return known && known.value !== "plaintext" ? HIGHLIGHTER_NAME[known.value] ?? known.value : "plaintext";
}

function highlightedHtml(code: string, language: string): string {
  if (language === "plaintext") return escapeHtml(code);
  return hljs.highlight(code, { language, ignoreIllegals: true }).value;
}

const SPAN_OPEN = /^<span[^>]*>/;

// A token such as a block comment can run over several lines. Each line closes the spans that are
// open at its end and opens them again at its start, so a line is valid HTML alone.
export function splitLines(html: string): string[] {
  const lines: string[] = [];
  const open: string[] = [];
  let line = "";
  let position = 0;

  while (position < html.length) {
    const rest = html.slice(position);
    const tag = SPAN_OPEN.exec(rest)?.[0];

    if (tag) {
      open.push(tag);
      line += tag;
      position += tag.length;
    } else if (rest.startsWith("</span>")) {
      open.pop();
      line += "</span>";
      position += "</span>".length;
    } else if (rest[0] === "\n") {
      lines.push(line + "</span>".repeat(open.length));
      line = open.join("");
      position += 1;
    } else {
      line += rest[0];
      position += 1;
    }
  }

  lines.push(line + "</span>".repeat(open.length));
  return lines;
}

export const loadCodeData: CoreDataLoader = async ({ settings }): Promise<CodeData> => {
  const code = typeof settings.code === "string" ? settings.code.replace(/\r\n?/g, "\n") : "";
  return { lines: splitLines(highlightedHtml(code, languageOf(settings.language))) };
};
