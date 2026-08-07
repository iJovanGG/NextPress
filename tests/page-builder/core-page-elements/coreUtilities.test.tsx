import { beforeAll, describe, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PageRenderer from "NextPress/page-builder/PageRenderer";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import type { CanvasNode } from "NextPress/documents/tree";
import { registerCorePageElements } from "../../helpers/testAddon";
import { elementRule } from "../../helpers/elementCss";

// The core elements carry their look as Tailwind utilities, next to the np-core-* hook classes.
// The style variables are read by the element stylesheet, under the hook classes.
vi.mock("NextPress/page-builder/registry/dataLoader", () => ({ loadInitialData: vi.fn(async () => null) }));

beforeAll(registerCorePageElements);

function node(id: string, settings: Record<string, unknown>): CanvasNode {
  return { key: `${id}-1`, elementId: coreElementId(id), props: {}, settings, children: [] };
}

async function html(id: string, settings: Record<string, unknown> = {}) {
  return renderToStaticMarkup(<>{await new PageRenderer().renderPage([node(id, settings)])}</>);
}

describe("layout elements", () => {
  test("a boxed container lays out its inner box from the container variables", async () => {
    const markup = await html("container", { layout: "grid" });
    expect(markup).toMatch(/np-core-container__inner [^"]*np-core-container__grid/);
    expect(elementRule(".np-core-container__grid")).toContain("grid-template-columns: var(--np-container-columns)");
    expect(elementRule(".np-core-container__inner")).toContain("max-width: var(--np-container-max-width)");
  });

  test("a full width flexbox container lays out the root box", async () => {
    const markup = await html("container", { contentWidth: "full" });
    expect(markup).toMatch(/np-core-container--full [^"]*np-core-container__flex/);
    expect(elementRule(".np-core-container__flex")).toContain("flex-direction: var(--np-container-direction)");
  });

  test("the html element keeps its content in a flow-root box", async () => {
    expect(await html("html", { code: "<p>x</p>" })).toContain("np-core-html__content flow-root");
  });

  test("the svg box reads the width and the alignment variables", async () => {
    const markup = await html("svg", { code: "<svg></svg>" });
    expect(markup).toContain("np-core-svg__box");
    expect(markup).toContain("np-core-svg__align");
    expect(elementRule(".np-core-svg__box")).toContain("width: var(--np-svg-width, 100%)");
    expect(elementRule(".np-core-svg__align")).toContain("justify-content: var(--np-svg-align, start)");
  });
});

describe("text elements", () => {
  test("the heading title has the class that its typography setting targets", async () => {
    expect(await html("heading", { title: "Hi" })).toContain('class="np-core-heading__title"');
  });

  test("the button takes its color from the variant and a dark-aware hover", async () => {
    const markup = await html("button", { variant: "secondary", size: "sm" });
    expect(markup).toContain("np-core-button--secondary");
    expect(markup).toContain("np-core-button--sm");
    expect(elementRule(".np-core-button--sm")).toContain("padding: 0.375rem 0.75rem");
    const rule = elementRule(".np-core-button--secondary");
    expect(rule).toContain("background: var(--np-button-background, var(--color-secondary))");
    expect(rule).toMatch(/@variant hover \{\s*background: var\(--np-button-background-hover/);
  });

  test("a full width button is a block", async () => {
    expect(await html("button", { fullWidth: true })).toContain("np-core-button--full");
    expect(elementRule(".np-core-button--full")).toMatch(/display: block;\s*width: 100%/);
  });

  test("the divider color is a style setting or the site divider color, with a dark value", async () => {
    const markup = await html("divider");
    expect(markup).toContain("np-core-divider__box");
    const rule = elementRule(".np-core-divider__box");
    expect(rule).toContain("color: var(--np-divider-color, var(--color-divider))");
    expect(rule).toMatch(/@variant dark \{\s*color: var\(--np-divider-color, var\(--color-divider-dark\)\)/);
  });

  test("the spacer box has the height variable", async () => {
    expect(await html("spacer")).toContain("np-core-spacer");
    expect(elementRule(".np-core-spacer")).toContain("height: var(--np-spacer-height, 50px)");
  });
});

describe("interactive elements", () => {
  const items = [
    { title: "One", content: "a" },
    { title: "Two", content: "b" },
  ];

  test("an accordion item turns its arrow when it is open", async () => {
    const markup = await html("accordion", { items });
    expect(markup).toContain("group-open:rotate-180");
    expect(markup).toContain("[&amp;::-webkit-details-marker]:hidden");
  });

  test("the active tab takes the primary color and the others the muted color", async () => {
    const markup = await html("tabs", { items });
    expect(markup).toContain("np-core-tabs__tab--active border-primary");
    expect(markup).toContain("border-transparent text-secondary");
  });

  test("vertical tabs put the line on the right", async () => {
    const markup = await html("tabs", { items, orientation: "vertical" });
    expect(markup).toContain("np-core-tabs--vertical flex gap-6");
    expect(markup).toContain("border-r-2");
  });

  test("the counter number sets no color, so the site color applies", async () => {
    expect(await html("counter")).not.toContain("text-primary");
  });
});

describe("container card", () => {
  test("a linked card is an a tag and a card without a link keeps the chosen tag", async () => {
    expect(await html("container", { card: true, link: "/go", htmlTag: "section" })).toMatch(/^<a /);
    expect(await html("container", { card: true, htmlTag: "section" })).toMatch(/^<section /);
  });
});
