import { describe, expect, it } from "vitest";
import { sanitizeSvg, stripJavaScript } from "NextPress/sanitize/markup";

describe("stripJavaScript", () => {
  it.each([
    ["an entity tab inside the scheme", '<a href="java&#9;script:alert(1)">x</a>'],
    ["a raw tab inside the scheme", '<a href="java\tscript:alert(1)">x</a>'],
    ["a raw newline inside the scheme", '<a href="java\nscript:alert(1)">x</a>'],
    ["an entity carriage return inside the scheme", '<a href="java&#13;script:alert(1)">x</a>'],
    ["leading whitespace", '<a href="  javascript:alert(1)">x</a>'],
    ["a vbscript scheme", '<a href="vbscript:msgbox(1)">x</a>'],
    ["an object data URL", '<object data="javascript:alert(1)"></object>'],
    ["an object data URL with a hidden tab", '<object data="java&#9;script:alert(1)"></object>'],
    ["an embed src URL", '<embed src="javascript:alert(1)">'],
  ])("drops %s", (_, code) => {
    const { html, removed } = stripJavaScript(code);

    expect(html).not.toMatch(/script:/i);
    expect(removed).toBe(true);
  });

  it("drops srcdoc from an iframe but keeps the iframe", () => {
    const { html, removed } = stripJavaScript('<iframe srcdoc="<script>alert(1)</script>" title="t"></iframe>');

    expect(html).toBe('<iframe title="t"></iframe>');
    expect(removed).toBe(true);
  });

  it("keeps an object with an ordinary data URL", () => {
    const { html, removed } = stripJavaScript('<object data="/file.pdf"></object>');

    expect(html).toBe('<object data="/file.pdf"></object>');
    expect(removed).toBe(false);
  });

  it("keeps ordinary links", () => {
    expect(stripJavaScript('<a href="https://example.com/a b">x</a>').removed).toBe(false);
  });
});

describe("sanitizeSvg", () => {
  const UNSAFE = '<svg viewBox="0 0 1 1" onload="alert(1)"><script>alert(1)</script><path d="M0 0"/></svg>';

  it("returns the same clean markup when the same SVG comes again", () => {
    const first = sanitizeSvg(UNSAFE);

    expect(first).toBe('<svg viewBox="0 0 1 1"><path d="M0 0"></path></svg>');
    expect(sanitizeSvg(UNSAFE)).toBe(first);
  });

  it("keeps at most 500 SVGs and still cleans one that was dropped", () => {
    for (let index = 0; index < 600; index++) sanitizeSvg(`<svg><path d="M${index} 0"/></svg>`);

    expect(globalThis.__NEXTPRESS_SVG_CACHE__?.size).toBe(500);
    expect(sanitizeSvg(UNSAFE)).not.toContain("onload");
  });
});
