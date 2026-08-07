import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import PriceTiers from "../../nextpress/themes/nextpress-2026/src/PriceTiers";

const render = (tiers: Record<string, unknown>[]) => renderToStaticMarkup(<PriceTiers settings={{ tiers }} />);

test("a tier shows the title, the price, the tagline, one item for each feature line and the button", () => {
  const html = render([
    {
      title: "Starter",
      currency: "$",
      price: "11",
      period: "/mo",
      tagline: "Test",
      features: "One\n\n Two \n",
      buttonText: "Go",
      buttonUrl: "/signup",
    },
  ]);

  expect(html).toContain('<h3 class="np-pricing__title">Starter</h3>');
  expect(html).toContain('<span class="np-pricing__amount">11</span>');
  expect(html).toContain('<span class="np-pricing__period">/mo</span>');
  expect(html).toContain("<li>One</li><li>Two</li>");
  expect(html).toContain('href="/signup"');
  expect(html).not.toContain("<del");
});

test("a deal price takes the place of the price, and the regular price is crossed out", () => {
  const html = render([{ currency: "$", price: "51", dealPrice: "39" }]);

  expect(html).toContain('<span class="np-pricing__amount">39</span>');
  expect(html).toContain('<del class="np-pricing__regular">$51</del>');
});

test("a deal price with no regular price shows no crossed-out line", () => {
  const html = render([{ dealPrice: "39" }]);

  expect(html).toContain('<span class="np-pricing__amount">39</span>');
  expect(html).not.toContain("<del");
});

test("the featured tier has the ribbon, and the others do not", () => {
  const html = render([{ title: "A" }, { title: "B", featured: true }]);

  expect(html.match(/np-pricing__ribbon/g)).toHaveLength(1);
  expect(html).toContain("np-pricing__tier--featured");
});

test("the button shows only for a valid URL", () => {
  expect(render([{ buttonText: "Go", buttonUrl: "javascript:alert(1)" }])).not.toContain("np-core-button");
  expect(render([{ buttonText: "Go", buttonUrl: "" }])).not.toContain("np-core-button");
});

test("only 5 tiers show", () => {
  const html = render([{ title: "A" }, { title: "B" }, { title: "C" }, { title: "D" }, { title: "E" }, { title: "F" }]);

  expect(html.match(/np-pricing__tier /g)).toHaveLength(5);
});
