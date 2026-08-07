import { beforeAll, describe, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PageRenderer from "NextPress/page-builder/PageRenderer";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import type { CanvasNode } from "NextPress/documents/tree";
import { registerCorePageElements } from "../../helpers/testAddon";
import { hooksOnly } from "../../helpers/hooksOnly";

// What a visitor's HTML holds for the card, the accordion and the tabs.
vi.mock("NextPress/page-builder/registry/dataLoader", () => ({ loadInitialData: vi.fn(async () => null) }));

beforeAll(registerCorePageElements);

const KEY_ID = "00000000-0000-4000-8000-000000000001";

function node(id: string, settings: Record<string, unknown>, children: CanvasNode[] = []): CanvasNode {
  return { key: `${id}-${KEY_ID}`, elementId: coreElementId(id), props: {}, settings, children };
}

async function html(id: string, settings: Record<string, unknown> = {}, children: CanvasNode[] = []) {
  return hooksOnly(renderToStaticMarkup(<>{await new PageRenderer().renderPage([node(id, settings, children)])}</>));
}

function openTags(markup: string, tag: string): string[] {
  return markup.match(new RegExp(`<${tag}[^>]*>`, "g")) ?? [];
}

const ITEMS = [
  { title: "One", content: [{ tag: "p", children: ["First ", { tag: "strong", children: ["answer"] }] }] },
  { title: "Two", content: [{ tag: "p", children: ["Second"] }] },
];

describe("container with the card setting", () => {
  test("has the np-card class only when the setting is on", async () => {
    expect(await html("container", { card: true })).toContain("np-card");
    expect(await html("container", {})).not.toContain("np-card");
  });

  test("renders an a with the link; newTab adds target and rel", async () => {
    const markup = await html("container", { card: true, link: "/go", newTab: true });

    expect(markup).toMatch(/^<a [^>]*href="\/go"/);
    expect(markup).toContain('target="_blank"');
    expect(markup).toContain('rel="noopener"');
  });

  test("a link that fails the regex gives a div", async () => {
    expect(await html("container", { card: true, link: "javascript:alert(1)" })).toMatch(/^<div /);
  });

  test("a link without the card setting gives a div, unless the tag is a", async () => {
    expect(await html("container", { link: "/go" })).toMatch(/^<div /);
  });

  test("holds its children", async () => {
    const markup = await html("container", { card: true }, [node("heading", { title: "Inside" })]);

    expect(markup).toContain("Inside");
  });

  test("the card element is not registered", async () => {
    expect(await html("card")).toBe("");
  });
});

describe("accordion", () => {
  test("each item is a details with a summary that holds the title tag", async () => {
    const markup = await html("accordion", { items: ITEMS, firstOpen: false });

    expect(markup).toContain(
      '<details class="np-core-accordion__item"><summary class="np-core-accordion__summary"><h3 class="np-core-accordion__title">One</h3><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"></path></svg></summary><div class="np-core-accordion__content"><p>First <strong>answer</strong></p></div></details>'
    );
    expect(openTags(markup, "details")).toHaveLength(2);
  });

  test("firstOpen opens only the first item", async () => {
    const [first, second] = openTags(await html("accordion", { items: ITEMS, firstOpen: true }), "details");

    expect(first).toContain("open");
    expect(second).not.toContain("open");
  });

  test("oneOpen gives every item the same name made from the node key", async () => {
    const markup = await html("accordion", { items: ITEMS, oneOpen: true });
    const names = [...markup.matchAll(/<details[^>]*name="([^"]*)"/g)].map((match) => match[1]);

    expect(names).toHaveLength(2);
    expect(names[0]).toContain(KEY_ID);
    expect(names[1]).toBe(names[0]);
  });

  test("without oneOpen the items have no name", async () => {
    expect(await html("accordion", { items: ITEMS, oneOpen: false })).not.toContain("name=");
  });

  test("the title tag is selectable and an unknown one falls back to h3", async () => {
    expect(await html("accordion", { items: ITEMS, titleTag: "span" })).toContain(
      '<span class="np-core-accordion__title">'
    );
    expect(await html("accordion", { items: ITEMS, titleTag: "script" })).toContain(
      '<h3 class="np-core-accordion__title">'
    );
  });

  function jsonLd(markup: string) {
    return [...markup.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((match) =>
      JSON.parse(match[1])
    );
  }

  test("faqSchema outputs one FAQPage with the title and the body as HTML", async () => {
    expect(jsonLd(await html("accordion", { items: ITEMS, faqSchema: true }))).toEqual([
      {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: "One",
            acceptedAnswer: { "@type": "Answer", text: "<p>First <strong>answer</strong></p>" },
          },
          { "@type": "Question", name: "Two", acceptedAnswer: { "@type": "Answer", text: "<p>Second</p>" } },
        ],
      },
    ]);
  });

  test("the JSON-LD cannot end its script tag", async () => {
    const items = [{ title: "</script><b>", content: [{ tag: "p", children: ["x"] }] }];

    expect((await html("accordion", { items, faqSchema: true })).match(/<\/script>/g)).toHaveLength(1);
  });

  test("no schema without faqSchema or without items", async () => {
    expect(await html("accordion", { items: ITEMS })).not.toContain("ld+json");
    expect(await html("accordion", { items: [], faqSchema: true })).not.toContain("ld+json");
  });
});

describe("tabs", () => {
  test("the first tab is active and the other panels are hidden", async () => {
    const markup = await html("tabs", { items: ITEMS });
    const [first, second] = openTags(markup, "div").filter((tag) => tag.includes('role="tabpanel"'));

    expect(markup).toContain('role="tablist"');
    expect(markup.match(/role="tab"/g)).toHaveLength(2);
    expect(markup.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(markup).toMatch(/np-core-tabs__tab np-core-tabs__tab--active[^>]*>One/);
    expect(first).not.toContain("hidden");
    expect(second).toContain("hidden");
  });

  test("defaultTab selects that tab", async () => {
    const markup = await html("tabs", { items: ITEMS, defaultTab: 2 });
    const [first, second] = openTags(markup, "div").filter((tag) => tag.includes('role="tabpanel"'));

    expect(markup).toMatch(/np-core-tabs__tab--active[^>]*>Two/);
    expect(first).toContain("hidden");
    expect(second).not.toContain("hidden");
  });

  test("a defaultTab larger than the item count selects the first tab", async () => {
    const markup = await html("tabs", { items: ITEMS, defaultTab: 9 });
    const [first] = openTags(markup, "div").filter((tag) => tag.includes('role="tabpanel"'));

    expect(first).not.toContain("hidden");
  });

  test("each tab points at its panel and the panel at its tab", async () => {
    const markup = await html("tabs", { items: ITEMS });
    const controls = [...markup.matchAll(/aria-controls="([^"]*)"/g)].map((match) => match[1]);
    const labels = [...markup.matchAll(/aria-labelledby="([^"]*)"/g)].map((match) => match[1]);

    expect(controls).toHaveLength(2);
    expect(labels).toHaveLength(2);
    for (const id of [...controls, ...labels]) expect(markup).toContain(`id="${id}"`);
  });

  test("vertical adds the modifier on an outer tag; horizontal has none", async () => {
    expect(await html("tabs", { items: ITEMS, orientation: "vertical" })).toContain('class="np-core-tabs--vertical"');
    expect(await html("tabs", { items: ITEMS })).not.toContain("np-core-tabs--vertical");
  });

  test("the panel holds the rich text", async () => {
    expect(await html("tabs", { items: ITEMS })).toContain("<p>First <strong>answer</strong></p>");
  });
});

test("no element output has a style attribute", async () => {
  const outputs = await Promise.all([
    html("container", { card: true, link: "/a" }),
    html("accordion", { items: ITEMS, faqSchema: true }),
    html("tabs", { items: ITEMS }),
  ]);

  for (const markup of outputs) expect(markup).not.toContain("style=");
});
