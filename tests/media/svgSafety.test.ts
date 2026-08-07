import { describe, expect, it } from "vitest";
import { activeSvgBytes, activeSvgContent } from "../../scripts/workers/svgSafety";

const wrap = (inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">${inner}</svg>`;

describe("activeSvgContent", () => {
  it.each([
    ["a script tag", wrap(`<script>alert(1)</script>`)],
    ["a script tag in upper case", wrap(`<SCRIPT>alert(1)</SCRIPT>`)],
    ["a script tag with a namespace prefix", wrap(`<s:script xmlns:s="http://www.w3.org/2000/svg">alert(1)</s:script>`)],
    ["a script tag with a space before the name", `<svg xmlns="http://www.w3.org/2000/svg">< script>alert(1)</script></svg>`],
    ["a script in a CDATA block", wrap(`<script><![CDATA[alert(1)]]></script>`)],
    ["an onload attribute", `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>`],
    ["an event attribute in upper case", wrap(`<rect ONCLICK="alert(1)"/>`)],
    ["an event attribute with a space before the equals sign", wrap(`<rect onclick ="alert(1)"/>`)],
    ["an event attribute in single quotes", wrap(`<rect onmouseover='alert(1)'/>`)],
    ["a javascript: link", wrap(`<a href="javascript:alert(1)"><rect/></a>`)],
    ["a javascript: xlink", wrap(`<a xlink:href="javascript:alert(1)"><rect/></a>`)],
    ["a javascript: link with a tab inside", wrap(`<a href="java&#9;script:alert(1)"><rect/></a>`)],
    ["a javascript: link with a raw tab inside", wrap(`<a href="java	script:alert(1)"><rect/></a>`)],
    ["a numeric entity", wrap(`<a href="&#106;avascript:alert(1)"><rect/></a>`)],
    ["a hex entity", wrap(`<a href="&#x6A;avascript:alert(1)"><rect/></a>`)],
    ["a foreignObject", wrap(`<foreignObject><iframe src="https://evil.test"/></foreignObject>`)],
    ["an iframe", wrap(`<iframe src="https://evil.test"/>`)],
    ["an embed", wrap(`<embed src="https://evil.test"/>`)],
    ["an object", wrap(`<object data="https://evil.test"/>`)],
    ["an animate tag", wrap(`<a><animate attributeName="href" values="javascript:alert(1)"/><rect/></a>`)],
    ["a set tag", wrap(`<a><set attributeName="href" to="javascript:alert(1)"/><rect/></a>`)],
    ["a DOCTYPE", `<!DOCTYPE svg [<!ENTITY x "&#60;script&#62;">]>${wrap("")}`],
    ["an ENTITY", `<?xml version="1.0"?><!ENTITY x "y">${wrap("")}`],
    ["an ATTLIST", `<!DOCTYPE svg [<!ATTLIST svg onload CDATA "alert(1)">]>${wrap("")}`],
    ["entities that join into javascript:", `<!DOCTYPE svg [<!ENTITY a "ja"><!ENTITY b "vascri"><!ENTITY c "pt:alert(1)">]>${wrap('<a href="&a;&b;&c;"><rect/></a>')}`],
    ["an empty inner section of a DOCTYPE", `<!DOCTYPE svg []>${wrap("")}`],
    ["a data URL of HTML", wrap(`<use href="data:text/html;base64,PHNjcmlwdD4="/>`)],
    ["an XSLT instruction", `<?xml-stylesheet type="text/xsl" href="#s"?>${wrap("")}`],
    ["an XSLT stylesheet", `<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:template match="/"><xsl:element name="script">x</xsl:element></xsl:template></xsl:stylesheet>`],
  ])("rejects %s", (_name, svg) => {
    expect(activeSvgContent(svg)).not.toBeNull();
  });

  it("names the reason", () => {
    expect(activeSvgContent(wrap(`<script>alert(1)</script>`))).toBe("a script tag");
    expect(activeSvgContent(wrap(`<rect onclick="x"/>`))).toBe("an event attribute");
  });

  it.each([
    ["only <", "<"],
    ["< and spaces", "<    "],
    ["an open DOCTYPE", "<!DOCTYPE "],
    ["a namespace prefix", "<a:b"],
    ["on and letters", ' onabcdefgh'],
    ["java and spaces", "j a v a s c r i p "],
  ])("scans a hostile file of %s inside the CPU limit", (_name, unit) => {
    const hostile = unit.repeat(Math.ceil((256 * 1024) / unit.length));
    const start = performance.now();

    activeSvgContent(hostile);

    expect(performance.now() - start).toBeLessThan(150);
  });

  it("finds the script at the end of a large file", () => {
    const filler = `<path d="M0 0L1 1"/>`.repeat(50_000);
    expect(activeSvgContent(wrap(filler + `<script>alert(1)</script>`))).not.toBeNull();
  });

  it.each([
    ["a plain shape", wrap(`<rect width="10" height="10" fill="red"/>`)],
    ["a style block", wrap(`<style>.a { fill: red; } .b:hover { fill: blue; }</style><rect class="a"/>`)],
    ["an internal link", wrap(`<defs><path id="p" d="M0 0"/></defs><use href="#p"/><use xlink:href="#p"/>`)],
    ["an external https link", wrap(`<a href="https://example.com"><rect/></a>`)],
    ["a gradient", wrap(`<defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient></defs><rect fill="url(#g)"/>`)],
    ["a data URL of a PNG", wrap(`<image href="data:image/png;base64,iVBORw0KGgo="/>`)],
    ["a title text with the word script", wrap(`<title>Handwriting description</title><rect/>`)],
    ["an attribute that only starts with on in its value", wrap(`<text>onload is a word</text>`)],
    ["a tag that starts with set", wrap(`<settings/>`)],
    ["a tag that starts with object", wrap(`<objective/>`)],
    ["an XML header", `<?xml version="1.0" encoding="UTF-8"?>\n${wrap(`<rect/>`)}`],
    ["a text entity", wrap(`<text>a &amp; b &lt; c</text>`)],
    ["a comment", wrap(`<!-- made by an editor --><rect/>`)],
    ["a plain DOCTYPE with a public identifier", `<?xml version="1.0"?>
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">${wrap("<rect/>")}`],
    ["a plain DOCTYPE with a system identifier", `<!DOCTYPE svg SYSTEM "svg11.dtd">${wrap("<rect/>")}`],
  ])("accepts %s", (_name, svg) => {
    expect(activeSvgContent(svg)).toBeNull();
  });
});

describe("activeSvgBytes", () => {
  const utf16 = (text: string) => {
    const bytes = new Uint8Array(2 + text.length * 2);
    bytes.set([0xff, 0xfe]);
    for (let i = 0; i < text.length; i++) bytes[2 + i * 2] = text.charCodeAt(i);
    return bytes;
  };

  it("rejects an SVG in UTF-16, which hides tags from a text scan", () => {
    expect(activeSvgBytes(utf16(wrap(`<script>alert(1)</script>`)))).not.toBeNull();
  });

  it("rejects bytes that are not UTF-8", () => {
    expect(activeSvgBytes(new Uint8Array([0x3c, 0xff, 0xfe, 0x3e]))).toBe("text that is not UTF-8");
  });

  it("rejects a NUL byte", () => {
    expect(activeSvgBytes(new TextEncoder().encode(wrap(`<rect/>`) + "\0"))).toBe("a NUL character");
  });

  it("finds an attack in UTF-8 bytes", () => {
    expect(activeSvgBytes(new TextEncoder().encode(wrap(`<script/>`)))).toBe("a script tag");
  });

  it("accepts a clean UTF-8 file with a non-ASCII text", () => {
    expect(activeSvgBytes(new TextEncoder().encode(wrap(`<text>Čačak – 東京</text>`)))).toBeNull();
  });

  it("rejects a script tag with a non-ASCII namespace prefix", () => {
    expect(activeSvgBytes(new TextEncoder().encode(wrap(`<ś:script xmlns:ś="http://www.w3.org/2000/svg"/>`)))).not.toBeNull();
  });
});
