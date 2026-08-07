import { beforeAll, describe, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PageRenderer from "NextPress/page-builder/PageRenderer";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import type { CanvasNode } from "NextPress/documents/tree";
import { registerCorePageElements } from "../../helpers/testAddon";
import { hooksOnly } from "../../helpers/hooksOnly";
import { elementRule } from "../../helpers/elementCss";

// What a visitor's HTML holds for the gallery, carousel and counter.
vi.mock("NextPress/page-builder/registry/dataLoader", () => ({ loadInitialData: vi.fn(async () => null) }));

beforeAll(registerCorePageElements);

function node(id: string, settings: Record<string, unknown>): CanvasNode {
  return { key: `${id}-1`, elementId: coreElementId(id), props: {}, settings, children: [] };
}

async function html(id: string, settings: Record<string, unknown> = {}) {
  return hooksOnly(renderToStaticMarkup(<>{await new PageRenderer().renderPage([node(id, settings)])}</>));
}

async function inner(id: string, settings: Record<string, unknown> = {}) {
  const markup = await html(id, settings);
  return markup.replace(/^<div class="[^"]*">/, "").replace(/<\/div>$/, "");
}

describe("counter", () => {
  test("renders the final number with the default comma separator", async () => {
    expect(await inner("counter", { start: 0, end: 12345 })).toBe(
      '<div class="np-core-counter__number"><span class="np-core-counter__value">12,345</span></div>'
    );
  });

  test("prefix, suffix and label are parts; the label tag is chosen", async () => {
    expect(await inner("counter", { end: 500, prefix: "$", suffix: "+", label: "Clients", labelTag: "h3" })).toBe(
      '<div class="np-core-counter__number"><span class="np-core-counter__prefix">$</span><span class="np-core-counter__value">500</span><span class="np-core-counter__suffix">+</span></div><h3 class="np-core-counter__label">Clients</h3>'
    );
  });

  test.each([
    ["comma", "1,234,567.50"],
    ["dot", "1.234.567,50"],
    ["space", "1 234 567.50"],
    ["none", "1234567.50"],
  ])("the %s separator formats decimals", async (separator, expected) => {
    expect(await inner("counter", { end: 1234567.5, decimals: 2, separator })).toContain(
      `<span class="np-core-counter__value">${expected}</span>`
    );
  });

  test("an unknown label tag falls back to p", async () => {
    expect(await inner("counter", { label: "L", labelTag: "script" })).toContain('<p class="np-core-counter__label">L</p>');
  });

  test("defaults count to 100", async () => {
    expect(await inner("counter")).toContain(">100</span>");
  });
});

function picture(name: string, alt: string | null = null) {
  return {
    filename: `${name}.jpg`,
    mimeType: "image/jpeg",
    size: 1,
    alt,
    sizes: {
      full: { key: `uploads/${name}.jpg`, width: 2000, height: 1000 },
      large: { key: `uploads/${name}-large.webp`, width: 1200, height: 600 },
      thumb: { key: `uploads/${name}-thumb.webp`, width: 400, height: 200 },
    },
  };
}

const IMAGES = [picture("a", "Alpha"), picture("b")];
const SRCSET = (name: string) => `/uploads/${name}.jpg 2000w, /uploads/${name}-large.webp 1200w, /uploads/${name}-thumb.webp 400w`;
const SIZES = (perRow: number) => `(max-width: 640px) 100vw, calc(100vw / ${perRow})`;

describe("gallery", () => {
  test("the normal layout lists every size as a srcset, and each item links to the full size", async () => {
    expect(await inner("gallery", { images: IMAGES })).toBe(
      '<div class="np-core-gallery__items">' +
        `<a class="np-core-gallery__item" href="/uploads/a.jpg"><img class="np-core-gallery__image" src="/uploads/a-large.webp" srcSet="${SRCSET("a")}" sizes="${SIZES(3)}" width="1200" height="600" loading="lazy" alt="Alpha"/></a>` +
        `<a class="np-core-gallery__item" href="/uploads/b.jpg"><img class="np-core-gallery__image" src="/uploads/b-large.webp" srcSet="${SRCSET("b")}" sizes="${SIZES(3)}" width="1200" height="600" loading="lazy" alt=""/></a>` +
        "</div>"
    );
  });

  test("masonry gives the modifier on the items tag", async () => {
    expect(await inner("gallery", { images: IMAGES, layout: "masonry" })).toMatch(
      /^<div class="np-core-gallery__items np-core-gallery--masonry">/
    );
  });

  test("the columns are a style field, so a stored columns value does not reach the element", async () => {
    expect(await inner("gallery", { images: IMAGES, columns: 4 })).toContain(`sizes="${SIZES(3)}"`);
  });

  test("without the lightbox the items are plain boxes", async () => {
    const markup = await inner("gallery", { images: IMAGES, lightbox: false });

    expect(markup).toContain('<div class="np-core-gallery__item"><img');
    expect(markup).not.toContain("<a ");
  });

  test("no images renders nothing on the live page", async () => {
    expect(await inner("gallery")).toBe("");
  });
});

describe("carousel", () => {
  test("the server renders every slide in the track", async () => {
    const markup = await inner("carousel", { images: [...IMAGES, picture("c")] });

    expect(markup.match(/class="np-core-carousel__slide( np-core-carousel__slide--active)?"/g)).toHaveLength(3);
    expect(markup).toContain('<img class="np-core-carousel__image" src="/uploads/a-large.webp"');
    expect(markup).toContain(`srcSet="${SRCSET("a")}" sizes="${SIZES(1)}"`);
    expect(markup).toContain('<div class="np-core-carousel__viewport" tabindex="0"><div class="np-core-carousel__track">');
  });

  test("the outer tag always has the wrapper class, and autoplay adds the modifier", async () => {
    expect(await inner("carousel", { images: IMAGES })).toMatch(
      /^<div class="np-core-carousel__wrapper np-core-carousel--slides-only"[^>]*><div class="np-core-carousel__viewport"/
    );
    expect(await inner("carousel", { images: IMAGES, autoplay: true })).toMatch(
      /^<div class="np-core-carousel__wrapper np-core-carousel--autoplay np-core-carousel--slides-only"[^>]*><div class="np-core-carousel__viewport"/
    );
  });

  test("with the neighbors shown, the carousel is not limited to the slides in view", async () => {
    expect(await inner("carousel", { images: IMAGES, showOthers: true })).toMatch(/^<div class="np-core-carousel__wrapper"[^>]*>/);
  });

  test("no images renders nothing on the live page", async () => {
    expect(await inner("carousel")).toBe("");
  });

  test("described slides show the description above or below the image, and skip a slide without an image", async () => {
    const slides = [{ image: IMAGES[0], header: "Head", description: "First" }, { description: "No image" }];
    const below = await inner("carousel", { source: "described", slides, images: IMAGES });
    const above = await inner("carousel", { source: "described", slides, captionPosition: "above" });

    expect(below.match(/class="np-core-carousel__slide[ "]/g)).toHaveLength(1);
    const caption =
      '<div class="np-core-carousel__caption"><p class="np-core-carousel__header">Head</p><p class="np-core-carousel__description">First</p></div>';
    expect(below).toMatch(new RegExp(`<img [^>]*/>${caption}`));
    expect(above).toContain(`${caption}<img `);
  });
});

test("no media element output has a style attribute", async () => {
  const outputs = await Promise.all([
    html("gallery", { images: IMAGES }),
    html("carousel", { images: IMAGES, autoplay: true }),
    html("counter", { prefix: "$", label: "x" }),
  ]);

  for (const markup of outputs) expect(markup).not.toContain("style=");
});

describe("media utilities", () => {
  async function raw(id: string, settings: Record<string, unknown>) {
    return renderToStaticMarkup(<>{await new PageRenderer().renderPage([node(id, settings)])}</>);
  }

  test("the gallery grid reads the columns and the gap variables", async () => {
    const markup = await raw("gallery", { images: IMAGES });
    expect(markup).toContain("np-core-gallery__items grid");
    const rule = elementRule(".np-core-gallery__items");
    expect(rule).toContain("grid-template-columns: repeat(var(--np-gallery-columns, 3), minmax(0, 1fr))");
    expect(rule).toContain("gap: var(--np-gallery-gap, 10px)");
  });

  test("the masonry gallery uses CSS columns and the items keep together", async () => {
    const markup = await raw("gallery", { images: IMAGES, layout: "masonry" });
    expect(markup).toContain("np-core-gallery--masonry block");
    expect(markup).toContain("break-inside-avoid");
    expect(markup).not.toContain("np-core-gallery__items grid");
    expect(elementRule(".np-core-gallery--masonry")).toContain("column-count: var(--np-gallery-columns, 3)");
  });
});
