import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
// The built barrel needs the host React, so the test takes the renderer from its source.
vi.mock("nextpress/exports/components", async () => ({
  renderRichText: (await import("../../nextpress/page-builder/elements/richTextRenderer")).renderRichText,
}));

import IconBox from "../../nextpress/themes/nextpress-2026/src/IconBox";

const render = (settings: Record<string, unknown>, svg = "<svg></svg>") =>
  renderToStaticMarkup(<IconBox settings={settings} initialData={{ svg }} />);

test("a title with no title tag shows in an h3, and no link", () => {
  const html = render({ title: "Modular Design" });
  expect(html).toContain('<h3 class="np-iconbox__title">Modular Design</h3>');
  expect(html).not.toContain("<a");
});

test("the title tag setting picks the tag, and an unknown tag falls back to h3", () => {
  expect(render({ title: "T", titleTag: "h5" })).toContain("<h5");
  expect(render({ title: "T", titleTag: "script" })).toContain("<h3");
});

test("a valid link shows the link text with the chosen style", () => {
  const html = render({ link: "/about", linkText: "More", linkStyle: "button", newTab: true });
  expect(html).toContain('class="np-iconbox__link np-core-button__link np-core-button--primary np-core-button--md"');
  expect(html).toContain('href="/about" target="_blank" rel="noopener">More</a>');
});

test("an invalid link shows no link", () => {
  expect(render({ link: "javascript:alert(1)" })).not.toContain("<a");
});

test("the icon has a circle unless the circle setting is off", () => {
  expect(render({})).toContain('class="np-iconbox__icon np-iconbox__icon--circle"');
  expect(render({ circle: false })).toContain('class="np-iconbox__icon"');
});

test("no SVG code shows no icon circle, and the card setting adds the card class", () => {
  const html = render({ card: true }, "");
  expect(html).not.toContain("np-iconbox__icon");
  expect(html).toContain('class="np-iconbox np-card"');
});

test("a rich text description shows its formatting in one box", () => {
  const description = [{ tag: "p", children: ["Rich ", { tag: "strong", children: ["bold"] }] }];
  const html = render({ description });
  expect(html).toContain('<div class="np-iconbox__description"><p>Rich <strong>bold</strong></p></div>');
});

test("a description stored as plain text shows as one paragraph", () => {
  expect(render({ description: "Plain" })).toContain('<div class="np-iconbox__description"><p>Plain</p></div>');
});

test("an empty description shows no box", () => {
  expect(render({ description: [] })).not.toContain("np-iconbox__description");
  expect(render({ description: "" })).not.toContain("np-iconbox__description");
});
