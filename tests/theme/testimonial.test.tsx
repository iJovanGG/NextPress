import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import Testimonial from "../../nextpress/themes/nextpress-2026/src/Testimonial";

const render = (settings: Record<string, unknown>) => renderToStaticMarkup(<Testimonial settings={settings} />);

test("the quote, the author and the source show", () => {
  const html = render({ quote: "Great", author: "Ana", source: "Facebook" });
  expect(html).toContain('<blockquote class="np-testimonial__quote"><p>Great</p></blockquote>');
  expect(html).toContain('<span class="np-testimonial__author">By Ana</span>');
  expect(html).toContain('<span class="np-testimonial__source">Facebook</span>');
});

test("empty values show no quote and no caption", () => {
  const html = render({ quote: "", author: "", source: "" });
  expect(html).not.toContain("<blockquote");
  expect(html).not.toContain("<figcaption");
});

test("the card setting adds the card class", () => {
  expect(render({ card: true })).toContain('class="np-testimonial np-card"');
  expect(render({ card: false })).toContain('class="np-testimonial"');
});
