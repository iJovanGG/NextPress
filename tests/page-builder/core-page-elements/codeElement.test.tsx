import { beforeAll, describe, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PageRenderer from "NextPress/page-builder/PageRenderer";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import type { CanvasNode } from "NextPress/documents/tree";
import { CODE_LANGUAGES } from "NextPress/page-builder/elements/codeBlock";
import { loadCodeData, splitLines } from "NextPress/page-builder/elements/codeHighlight";
import { registerCorePageElements } from "../../helpers/testAddon";

// What a visitor's HTML holds for the code element.
vi.mock("NextPress/page-builder/registry/dataLoader", () => ({ loadInitialData: vi.fn(async () => null) }));

beforeAll(registerCorePageElements);

function node(settings: Record<string, unknown>): CanvasNode {
  return { key: "code-1", elementId: coreElementId("code"), props: {}, settings, children: [] };
}

function codeContext(settings: Record<string, unknown>) {
  return { settings, params: {}, searchParams: {}, documentContext: "live" as const };
}

async function html(settings: Record<string, unknown>) {
  return renderToStaticMarkup(<>{await new PageRenderer().renderPage([node(settings)])}</>);
}

describe("splitLines", () => {
  test("a span that runs over lines is closed and opened again on each line", () => {
    expect(splitLines('<span class="hljs-comment">/* a\nb */</span>\nx')).toEqual([
      '<span class="hljs-comment">/* a</span>',
      '<span class="hljs-comment">b */</span>',
      "x",
    ]);
  });

  test("text without a span is split on the line breaks", () => {
    expect(splitLines("a\n\nb")).toEqual(["a", "", "b"]);
  });
});

describe("the code element", () => {
  test("colors the tokens of the language", async () => {
    const markup = await html({ code: 'const x = "hi";', language: "javascript" });

    expect(markup).toContain('<span class="hljs-keyword">const</span>');
    expect(markup).toContain('<span class="hljs-string">&quot;hi&quot;</span>');
  });

  test("shows one number for each line, from the first line number", async () => {
    const markup = await html({ code: "a\nb\nc", language: "plaintext", startLine: 8 });

    expect(markup.match(/np-core-code__number/g)).toHaveLength(3);
    expect(markup).toContain(">8</span>");
    expect(markup).toContain(">10</span>");
  });

  test("line numbers off gives one column and no numbers", async () => {
    const markup = await html({ code: "a\nb", language: "plaintext", lineNumbers: false });

    expect(markup).not.toContain("np-core-code__number");
    expect(markup).toContain("grid-cols-1");
  });

  test("escapes markup in the code, whatever the language", async () => {
    for (const language of ["plaintext", "html", "javascript"]) {
      const markup = await html({ code: "<script>alert(1)</script>", language });

      expect(markup).not.toContain("<script>");
    }
  });

  test("a language outside the list is plain text", async () => {
    const { lines } = (await loadCodeData(codeContext({ code: "<b>", language: "klingon" }))) as { lines: string[] };

    expect(lines).toEqual(["&lt;b&gt;"]);
  });

  test("every listed language colors without an error", async () => {
    for (const { value } of CODE_LANGUAGES) {
      await expect(loadCodeData(codeContext({ code: "a = 1;\n# b\n// c", language: value }))).resolves.toHaveProperty("lines");
    }
  });

  test("shows nothing when the code is empty", async () => {
    expect(await html({ code: "  " })).not.toContain("<pre");
  });
});
