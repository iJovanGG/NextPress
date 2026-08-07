import { beforeAll, describe, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PageRenderer from "NextPress/page-builder/PageRenderer";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import type { CanvasNode } from "NextPress/documents/tree";
import { registerCorePageElements } from "../../helpers/testAddon";
import { hooksOnly } from "../../helpers/hooksOnly";

// What a visitor's HTML holds for the basic core elements.
vi.mock("NextPress/page-builder/registry/dataLoader", () => ({ loadInitialData: vi.fn(async () => null) }));

beforeAll(registerCorePageElements);

function node(id: string, settings: Record<string, unknown>): CanvasNode {
  return { key: `${id}-1`, elementId: coreElementId(id), props: {}, settings, children: [] };
}

async function html(id: string, settings: Record<string, unknown> = {}) {
  return renderToStaticMarkup(<>{await new PageRenderer().renderPage([node(id, settings)])}</>);
}

// The renderer wraps each element in a host div that holds the type class.
async function inner(id: string, settings: Record<string, unknown> = {}) {
  const markup = hooksOnly(await html(id, settings));
  return markup.replace(/^<div class="[^"]*">/, "").replace(/<\/div>$/, "");
}

test("no element output has a style attribute", async () => {
  const outputs = await Promise.all([
    html("heading", { title: "Hi", subheading: "Sub", link: "/a" }),
    html("text"),
    html("button", { link: "/a" }),
    html("divider"),
    html("divider", { text: "or" }),
    html("spacer"),
  ]);

  for (const markup of outputs) expect(markup).not.toContain("style=");
});

describe("heading", () => {
  test("renders the title in the chosen tag with the subheading below", async () => {
    expect(await inner("heading", { title: "Hi", tag: "h1", subheading: "Sub" })).toBe(
      '<h1 class="np-core-heading__title">Hi</h1><p class="np-core-heading__subheading">Sub</p>'
    );
  });

  test("defaults to h2 and no subheading", async () => {
    expect(await inner("heading", { title: "Hi" })).toBe('<h2 class="np-core-heading__title">Hi</h2>');
  });

  test("subheading above gets the modifier on the outer tag and comes first", async () => {
    expect(
      await inner("heading", { title: "Hi", subheading: "Sub", subheadingTag: "span", subheadingPosition: "above" })
    ).toBe(
      '<div class="np-core-heading--subheading-above"><span class="np-core-heading__subheading">Sub</span><h2 class="np-core-heading__title">Hi</h2></div>'
    );
  });

  test("a valid link wraps the title text; newTab adds target and rel", async () => {
    expect(await inner("heading", { title: "Hi", link: "/a", newTab: true })).toBe(
      '<h2 class="np-core-heading__title"><a class="np-core-heading__link" href="/a" target="_blank" rel="noopener">Hi</a></h2>'
    );
  });

  test("a link that fails the regex is left out", async () => {
    expect(await inner("heading", { title: "Hi", link: "javascript:alert(1)" })).toBe(
      '<h2 class="np-core-heading__title">Hi</h2>'
    );
  });

  test("an unknown tag falls back to the default", async () => {
    expect(await inner("heading", { title: "Hi", tag: "script", subheading: "S", subheadingTag: "b" })).toBe(
      '<h2 class="np-core-heading__title">Hi</h2><p class="np-core-heading__subheading">S</p>'
    );
  });
});

describe("text", () => {
  test("renders the node tree in __content with align classes", async () => {
    const text = [
      { tag: "p", attrs: { class: "np-align-center" }, children: ["Hello ", { tag: "strong", children: ["you"] }] },
      { tag: "ul", children: [{ tag: "li", children: ["one"] }] },
    ];

    expect(await inner("text", { text })).toBe(
      '<div class="np-core-text__content"><p class="np-align-center">Hello <strong>you</strong></p><ul><li>one</li></ul></div>'
    );
  });

  test("an unsafe link is unwrapped", async () => {
    const text = [{ tag: "p", children: [{ tag: "a", attrs: { href: "javascript:x" }, children: ["t"] }] }];

    expect(await inner("text", { text })).toBe('<div class="np-core-text__content"><p>t</p></div>');
  });

  test("the default is the old paragraph text", async () => {
    expect(await inner("text")).toBe('<div class="np-core-text__content"><p>Paragraph text.</p></div>');
  });
});

describe("button", () => {
  test("always renders an a; an empty link has no href", async () => {
    expect(await inner("button", { text: "Go" })).toBe(
      '<a class="np-core-button__link np-core-button--primary np-core-button--md">Go</a>'
    );
  });

  test("defaults the text", async () => {
    expect(await inner("button")).toContain(">Click here</a>");
  });

  test("an invalid link gives no href", async () => {
    expect(await inner("button", { link: "ftp://x" })).not.toContain("href");
  });

  test("variant, size and fullWidth give modifiers", async () => {
    expect(await inner("button", { variant: "outline", size: "lg", fullWidth: true, link: "/x" })).toBe(
      '<a class="np-core-button__link np-core-button--outline np-core-button--lg np-core-button--full" href="/x">Click here</a>'
    );
  });

  test("rel holds noopener with newTab and nofollow with nofollow", async () => {
    expect(await inner("button", { link: "/x", newTab: true })).toContain('target="_blank" rel="noopener"');
    expect(await inner("button", { link: "/x", nofollow: true })).toContain('rel="nofollow"');
    expect(await inner("button", { link: "/x", newTab: true, nofollow: true })).toContain('rel="noopener nofollow"');
  });
});

describe("divider", () => {
  test("without text it is one hr", async () => {
    expect(await inner("divider")).toBe('<div class="np-core-divider__box"><hr class="np-core-divider__line"/></div>');
  });

  test("with text it is a separator with two lines and the position modifier", async () => {
    expect(await inner("divider", { text: "or", textPosition: "start", textTag: "p" })).toBe(
      '<div class="np-core-divider__box"><div role="separator" class="np-core-divider--text np-core-divider--text-start"><span class="np-core-divider__line"></span><p class="np-core-divider__text">or</p><span class="np-core-divider__line"></span></div></div>'
    );
  });

  test("the text position defaults to center and the tag to span", async () => {
    expect(await inner("divider", { text: "or" })).toContain(
      'np-core-divider--text np-core-divider--text-center"><span class="np-core-divider__line"></span><span class="np-core-divider__text">'
    );
  });
});

describe("spacer", () => {
  test("is one box that carries the node classes", async () => {
    expect(hooksOnly(await html("spacer"))).toMatch(/^<div class="np-core-spacer[^"]*"><\/div>$/);
  });
});
