import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PageRenderer, { type RenderContext } from "NextPress/page-builder/PageRenderer";
import { registerElement } from "NextPress/addon-runtime/componentRegistry";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import type { CanvasNode } from "NextPress/documents/tree";
import type { PickedMedia } from "NextPress/media/pickedMedia";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { coreElementComponents } from "NextPress/page-builder/coreElementComponents";
import { registerCorePageElements, testAddon } from "../helpers/testAddon";

// What a visitor's HTML holds for a saved page tree, rendered through the same
// renderer as the public route.
const BASE = "https://media.test";
const CLIENT_SRC = "/test/gallery.js";

function picked(overrides: Partial<PickedMedia> = {}): PickedMedia {
  return {
    mediaId: 4242,
    filename: "cat.jpg",
    mimeType: "image/jpeg",
    size: 1000,
    alt: "A cat",
    sizes: {
      full: { key: "a/full.jpg", width: 2000, height: 1000 },
      large: { key: "a/large.webp", width: 1200, height: 600 },
      thumb: { key: "a/thumb.webp", width: 300, height: 150 },
    },
    ...overrides,
  };
}

function node(elementId: string, settings: Record<string, unknown>): CanvasNode {
  return { key: `${elementId}-1`, elementId, props: {}, settings, children: [] };
}

const { loadInitialData } = vi.hoisted(() => ({ loadInitialData: vi.fn(async () => null) }));
vi.mock("NextPress/page-builder/registry/dataLoader", () => ({ loadInitialData }));

const gallery = testAddon("test", {
  pageElements: [{ name: "gallery", clientRenderFile: CLIENT_SRC, settings: [{ key: "photo", type: "filepicker" }] }],
});

async function html(nodes: CanvasNode[], live = new PageRenderer(), route: RenderContext = {}) {
  return renderToStaticMarkup(<>{await live.renderPage(nodes, route)}</>);
}

function img(markup: string): HTMLImageElement {
  const match = /<img [^>]*>/.exec(markup);
  if (!match) throw new Error(`no <img> in ${markup}`);
  const attrs = Object.fromEntries(
    [...match[0].matchAll(/([a-zA-Z-]+)="([^"]*)"/g)].map(([, name, value]) => [name.toLowerCase(), value])
  );
  return attrs as unknown as HTMLImageElement;
}

beforeAll(registerCorePageElements);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_R2_PUBLIC_BASE_URL", BASE);
  registerElement(CLIENT_SRC, (props) => (
    <pre data-gallery="">{JSON.stringify(props.settings)}</pre>
  ));
  nextpressRegistries.elements.register(gallery);
});

afterEach(() => {
  vi.unstubAllEnvs();
  nextpressRegistries.elements.unregisterAddon(gallery.key);
});

test("an Image node renders a responsive img from its picked file", async () => {
  const markup = await html([node(coreElementId("image"), { image: picked() })]);
  const tag = img(markup);

  expect(tag.src).toBe(`${BASE}/a/full.jpg`);
  expect(tag.srcset).toBe(
    `${BASE}/a/full.jpg 2000w, ${BASE}/a/large.webp 1200w, ${BASE}/a/thumb.webp 300w`
  );
  expect(tag.sizes).toBe("100vw");
  expect(tag.width).toBe("2000");
  expect(tag.height).toBe("1000");
  expect(tag.loading).toBe("lazy");
  expect(tag.alt).toBe("A cat");
});

test("the alt setting wins over the stored alt", async () => {
  const markup = await html([node(coreElementId("image"), { image: picked(), alt: "A dog" })]);

  expect(img(markup).alt).toBe("A dog");
});

test("with no alt anywhere, the alt is empty", async () => {
  const markup = await html([node(coreElementId("image"), { image: picked({ alt: null }) })]);

  expect(markup).toMatch(/<img [^>]*alt=""/);
});

test("a file with no widths renders no srcset and no dimensions", async () => {
  const markup = await html([
    node(coreElementId("image"), { image: picked({ sizes: { full: { key: "a/full.svg" } } }) }),
  ]);

  expect(markup.toLowerCase()).not.toContain("srcset");
  expect(markup).not.toContain("width=");
});

test("the HTML holds no media id", async () => {
  const markup = await html([
    node(coreElementId("image"), { image: picked() }),
    node("test:gallery", { photo: picked() }),
  ]);

  expect(markup).not.toContain("mediaId");
  expect(markup).not.toContain("4242");
});

test("a gallery setting's HTML and client settings hold no media id for any item", async () => {
  const photos = testAddon("photos", {
    pageElements: [
      { name: "photos", clientRenderFile: CLIENT_SRC, settings: [{ key: "shots", type: "gallery" }] },
    ],
  });
  nextpressRegistries.elements.register(photos);

  try {
    const markup = await html([
      node("photos:photos", {
        shots: [picked(), picked({ mediaId: 9999, filename: "dog.jpg" })],
      }),
    ]);
    const settings = JSON.parse(
      /<pre data-gallery="">(.*)<\/pre>/.exec(markup)![1].replaceAll("&quot;", '"')
    );

    expect(markup).not.toContain("mediaId");
    expect(markup).not.toContain("9999");
    expect(settings.shots).toHaveLength(2);
    for (const item of settings.shots) expect(item).not.toHaveProperty("mediaId");
  } finally {
    nextpressRegistries.elements.unregisterAddon(photos.key);
  }
});

test("a repeater setting's HTML holds no media id from a filepicker or gallery sub-field", async () => {
  const slides = testAddon("slides", {
    pageElements: [
      {
        name: "slides",
        clientRenderFile: CLIENT_SRC,
        settings: [
          {
            key: "items",
            type: "repeater",
            fields: [
              { key: "cover", type: "filepicker" },
              { key: "shots", type: "gallery" },
              { key: "caption", type: "text" },
            ],
          },
        ],
      },
    ],
  });
  nextpressRegistries.elements.register(slides);

  try {
    const markup = await html([
      node("slides:slides", {
        items: [
          {
            cover: picked(),
            shots: [picked(), picked({ mediaId: 9999, filename: "dog.jpg" })],
            caption: "Hello",
          },
        ],
      }),
    ]);
    const settings = JSON.parse(
      /<pre data-gallery="">(.*)<\/pre>/.exec(markup)![1].replaceAll("&quot;", '"')
    );

    expect(markup).not.toContain("mediaId");
    expect(markup).not.toContain("4242");
    expect(markup).not.toContain("9999");
    expect(settings.items[0].cover).not.toHaveProperty("mediaId");
    expect(settings.items[0].cover.sizes.full.key).toBe("a/full.jpg");
    expect(settings.items[0].shots).toHaveLength(2);
    for (const shot of settings.items[0].shots) expect(shot).not.toHaveProperty("mediaId");
    expect(settings.items[0].caption).toBe("Hello");
  } finally {
    nextpressRegistries.elements.unregisterAddon(slides.key);
  }
});

test("an Image node with no image renders nothing", async () => {
  const markup = await html([node(coreElementId("image"), {})]);

  expect(markup).not.toContain("<img");
  expect(markup).not.toContain("Pick an image");
});

test("a client element gets its file picker value without the media id", async () => {
  const markup = await html([node("test:gallery", { photo: picked() })]);
  const settings = JSON.parse(
    /<pre data-gallery="">(.*)<\/pre>/.exec(markup)![1].replaceAll("&quot;", '"')
  );

  expect(settings.photo).not.toHaveProperty("mediaId");
  expect(settings.photo.sizes.full.key).toBe("a/full.jpg");
});

test("a loader still gets the media id", async () => {
  const loaded = testAddon("loaded", {
    pageElements: [{
      name: "photo",
      clientRenderFile: CLIENT_SRC,
      loadData: "file:/loader.mjs;function:load",
      settings: [{ key: "photo", type: "filepicker" }],
    }],
  });
  nextpressRegistries.elements.register(loaded);

  try {
    await html([node("loaded:photo", { photo: picked() })]);
  } finally {
    nextpressRegistries.elements.unregisterAddon(loaded.key);
  }

  expect(loadInitialData).toHaveBeenCalledWith(
    "file:/loader.mjs;function:load",
    expect.objectContaining({
      settings: expect.objectContaining({ photo: expect.objectContaining({ mediaId: 4242 }) }),
    })
  );
});

test("an addon loader gets the live document context and the route", async () => {
  const loaded = testAddon("loaded", {
    pageElements: [{ name: "photo", clientRenderFile: CLIENT_SRC, loadData: "file:/loader.mjs;function:load" }],
  });
  nextpressRegistries.elements.register(loaded);

  try {
    await html([node("loaded:photo", {})], new PageRenderer(), {
      params: { slug: ["blog", "news"] },
      searchParams: { page: "2" },
    });
  } finally {
    nextpressRegistries.elements.unregisterAddon(loaded.key);
  }

  expect(loadInitialData).toHaveBeenCalledWith("file:/loader.mjs;function:load", {
    settings: {},
    params: { slug: ["blog", "news"] },
    searchParams: { page: "2" },
    documentContext: "live",
  });
});

test("a core loader gets the live document context and the route", async () => {
  const loader = vi.fn(async () => null);
  const config = coreElementComponents[coreElementId("menu")];
  const original = config.loadCoreData;
  config.loadCoreData = loader;

  try {
    await html([node(coreElementId("menu"), { menu: "main" })], new PageRenderer(), {
      params: { slug: ["about"] },
      searchParams: {},
    });
  } finally {
    config.loadCoreData = original;
  }

  expect(loader).toHaveBeenCalledWith(
    expect.objectContaining({
      params: { slug: ["about"] },
      searchParams: {},
      documentContext: "live",
    })
  );
});

test("the core Header element gives its context to the theme header loader unchanged", async () => {
  const active = vi.spyOn(nextpressRegistries.theme, "active").mockReturnValue({
    header: { clientRenderFile: CLIENT_SRC, loadData: "file:/header.mjs;function:load" },
  } as ReturnType<typeof nextpressRegistries.theme.active>);

  try {
    await html([node(coreElementId("header"), { layout: "x" })], new PageRenderer(), {
      params: { slug: ["a"] },
      searchParams: { q: "b" },
    });
  } finally {
    active.mockRestore();
  }

  expect(loadInitialData).toHaveBeenCalledWith("file:/header.mjs;function:load", {
    settings: {},
    params: { slug: ["a"] },
    searchParams: { q: "b" },
    documentContext: "live",
  });
});

test("the CSS ID and classes go on the element's box, on structural and wrapped elements", async () => {
  const container = node(coreElementId("container"), { htmlTag: "section", cssId: "hero", cssClasses: " big  dark " });
  const image = node(coreElementId("image"), { image: picked(), cssId: "photo", cssClasses: "framed" });
  const markup = await html([container, image]);

  expect(markup).toMatch(/<section id="hero" class="np-core-container [^"]*big dark[ "]/);
  expect(markup).toContain('<div id="photo" class="np-core-image framed">');
});

test("custom attributes go on the element's box, after any line that is not allowed is dropped", async () => {
  const customAttributes = [
    "data-track|hero",
    "aria-label | Main banner ",
    "hidden",
    "data-element-id|banner",
    "data-selected|x",
    "onclick|alert(1)",
    "ONMOUSEOVER|alert(1)",
    "style|color:red",
    "class|x",
    "id|other",
    "key|x",
    'bad name|x',
    '"x|y',
  ].join("\n");
  const markup = await html([
    node(coreElementId("container"), { htmlTag: "section", cssId: "hero", customAttributes }),
    node(coreElementId("image"), { image: picked(), customAttributes: "data-track|photo" }),
  ]);

  expect(markup).toMatch(
    /<section data-track="hero" aria-label="Main banner" hidden="" id="hero" class="np-core-container[ "]/
  );
  expect(markup).toContain('<div data-track="photo" class="np-core-image">');
  expect(markup).not.toMatch(/onclick|onmouseover|color:red|key=|"other"|data-element-id|data-selected/i);
});

test("a CSS ID or class list that fails its regex is left out", async () => {
  const markup = await html([
    node(coreElementId("container"), { htmlTag: "section", cssId: '1x" onclick="alert(1)', cssClasses: 'ok" onclick="x' }),
  ]);

  expect(markup).not.toContain("onclick");
  expect(markup).toMatch(/<section class="np-core-container[ "]/);
});

describe("the container", () => {
  const CONTAINER = coreElementId("container");
  const container = (settings: Record<string, unknown>, children: CanvasNode[] = []): CanvasNode => ({
    ...node(CONTAINER, settings),
    key: "container-00000000-0000-4000-8000-000000000001",
    children,
  });
  const child = { ...node(coreElementId("image"), { image: picked() }), key: "image-1" };

  // The opening tag of the markup's first element.
  const rootTag = (markup: string) => /^<[^>]*>/.exec(markup)![0];

  test.each(["div", "section", "header", "footer", "main", "article", "aside", "nav", "a"])(
    "the %s tag is the root tag",
    async (tag) => {
      const markup = await html([container({ htmlTag: tag })]);

      expect(rootTag(markup)).toMatch(new RegExp(`^<${tag}[ >]`));
      expect(markup.endsWith(`</${tag}>`)).toBe(true);
    }
  );

  test("the tag is div by default and for a tag that is not offered", async () => {
    expect(rootTag(await html([container({})]))).toMatch(/^<div /);
    expect(rootTag(await html([container({ htmlTag: "script" })]))).toMatch(/^<div /);
  });

  test("the a tag writes the link, and Open in New Tab writes target and rel", async () => {
    const same = rootTag(await html([container({ htmlTag: "a", link: "https://example.test/x" })]));
    expect(same).toContain('href="https://example.test/x"');
    expect(same).not.toContain("target=");
    expect(same).not.toContain("rel=");

    const tab = rootTag(await html([container({ htmlTag: "a", link: "/about", newTab: true })]));
    expect(tab).toContain('href="/about"');
    expect(tab).toContain('target="_blank"');
    expect(tab).toContain('rel="noopener"');
  });

  test.each(["#top", "mailto:a@b.test", "tel:+123", "http://example.test"])("the link %s is written", async (link) => {
    expect(rootTag(await html([container({ htmlTag: "a", link })]))).toContain(`href="${link}"`);
  });

  test.each(["javascript:alert(1)", "JAVASCRIPT:alert(1)", " javascript:alert(1)", "data:text/html,x", "example.test"])(
    "a refused link %s writes no href",
    async (link) => {
      const markup = await html([container({ htmlTag: "a", link, customAttributes: "href|javascript:alert(2)" })]);

      expect(rootTag(markup)).toMatch(/^<a /);
      expect(markup).not.toContain("href");
    }
  );

  test("a tag other than a writes no link", async () => {
    const markup = await html([container({ htmlTag: "div", link: "https://example.test", newTab: true })]);

    expect(markup).not.toMatch(/href|target|rel=/);
  });

  test("a boxed container holds its children in one inner box, a full width one holds them itself", async () => {
    const boxed = await html([container({}, [child])]);
    expect(boxed).toMatch(/^<div class="np-core-container [^"]*"><div class="[^"]*"><div class="contents"><div [^>]*class="np-core-image/);

    const full = await html([container({ contentWidth: "full" }, [child])]);
    expect(full).toMatch(/^<div class="np-core-container [^"]*"><div class="contents"><div [^>]*class="np-core-image/);
  });

  test("a grid container makes the box that holds its children the grid", async () => {
    const boxed = await html([container({ layout: "grid" }, [child])]);
    expect(boxed).toMatch(
      /^<div class="np-core-container [^"]*"><div class="np-core-container__inner [^"]*np-core-container__grid[ "][^>]*><div class="contents"><div [^>]*class="np-core-image/
    );

    const full = await html([container({ layout: "grid", contentWidth: "full" }, [child])]);
    expect(full).toMatch(/^<div class="np-core-container [^"]*np-core-container__grid[ "][^>]*><div class="contents">/);
  });

  test("a flexbox container has no grid box", async () => {
    for (const contentWidth of ["boxed", "full"]) {
      expect(await html([container({ contentWidth }, [child])])).not.toContain("np-core-container__grid");
    }
  });

  test("the CSS ID, the classes and the custom attributes go on the root tag", async () => {
    for (const contentWidth of ["boxed", "full"]) {
      const markup = await html([
        container({ contentWidth, htmlTag: "section", cssId: "hero", cssClasses: "big dark", customAttributes: "data-track|hero" }, [child]),
      ]);

      expect(rootTag(markup)).toMatch(
        /^<section data-track="hero" id="hero" class="np-core-container np-00000000-0000-4000-8000-000000000001 big dark[ "]/
      );
      expect(markup.match(/id="hero"/g)).toHaveLength(1);
      expect(markup.match(/data-track="hero"/g)).toHaveLength(1);
    }
  });
});

describe("svg element", () => {
  const UNSAFE =
    '<svg viewBox="0 0 4 4" onload="steal()"><script>steal()</script><foreignObject><p>x</p></foreignObject>' +
    '<use href="https://evil.test/a.svg#b"/><use xlink:href="#ok"/><path d="M0 0"/></svg>';
  const svg = (settings: Record<string, unknown>) => html([node(coreElementId("svg"), settings)]);

  test("the server removes unsafe code and keeps the case of attributes", async () => {
    const markup = await svg({ code: UNSAFE });

    expect(markup).toContain('viewBox="0 0 4 4"');
    expect(markup).toContain('xlink:href="#ok"');
    expect(markup).toContain('<path d="M0 0">');
    for (const unsafe of ["onload", "<script", "steal", "foreignObject", "evil.test"]) {
      expect(markup).not.toContain(unsafe);
    }
  });

  test("without a title the svg is hidden from screen readers", async () => {
    const markup = await svg({ code: UNSAFE });

    expect(markup).toMatch(/<svg [^>]*aria-hidden="true"/);
    expect(markup).not.toContain("<title>");
    expect(markup).not.toContain("role=");
  });

  test("with a title the svg is an image with a title child", async () => {
    const markup = await svg({ code: UNSAFE, title: "Logo <b>" });

    expect(markup).toMatch(/<svg [^>]*role="img"/);
    expect(markup).toMatch(/<svg [^>]*><title>Logo &lt;b&gt;<\/title>/);
    expect(markup).not.toContain("aria-hidden");
  });

  test("the svg sits in the __svg part and a link wraps that in __link", async () => {
    const plain = await svg({ code: UNSAFE });
    const linked = await svg({ code: UNSAFE, link: "/home", newTab: true });

    expect(plain).toMatch(/<div class="np-core-svg__svg [^"]*"><svg /);
    expect(plain).not.toContain("<a ");
    expect(linked).toMatch(/<a [^>]*class="np-core-svg__link [^"]*"/);
    expect(linked).toMatch(/<a [^>]*href="\/home"/);
    expect(linked).toMatch(/<a [^>]*target="_blank"/);
  });

  test("a link that fails the link rule is left out", async () => {
    expect(await svg({ code: UNSAFE, link: "javascript:steal()" })).not.toContain("<a ");
  });

  test("an empty or invalid value renders nothing inside the element", async () => {
    for (const code of [undefined, "", "<div>x</div>", "<svg></svg><svg></svg>"]) {
      expect(await svg({ code })).not.toMatch(/<svg|__svg|__link/);
    }
  });
});

describe("html element", () => {
  const SCRIPTS =
    '<p>hello</p><script src="https://cdn.test/lib.js"></script><script>window.__a = 1;</script>';
  const rawHtml = (code: string) => html([node(coreElementId("html"), { code })]);

  test("the markup and its scripts are in __content in document order", async () => {
    const markup = await rawHtml(SCRIPTS);

    expect(markup).toContain('<div class="np-core-html__content flow-root">');
    expect(markup).toContain("<p>hello</p>");
    expect(markup.indexOf("https://cdn.test/lib.js")).toBeGreaterThan(markup.indexOf("hello"));
    expect(markup.indexOf("window.__a = 1;")).toBeGreaterThan(markup.indexOf("cdn.test/lib.js"));
  });

  test("the page parser does not run the scripts, so the client runs each once", async () => {
    const markup = await rawHtml(SCRIPTS);

    expect(markup).not.toMatch(/<script(?![^>]*np-pending)/);
  });

  test("an empty value renders nothing inside the element", async () => {
    expect(await rawHtml("")).not.toContain("np-core-html__content");
  });
});

test("no core code element writes a style attribute", async () => {
  const markup = await html([
    node(coreElementId("svg"), { code: "<svg></svg>", svgWidth: { size: 50, unit: "%" } }),
    node(coreElementId("html"), { code: "<p>x</p>" }),
  ]);

  expect(markup).not.toContain("style=");
});

describe("required stylesheets", () => {
  const shared = { url: "/plugin/shop/shared.css?v=1", hash: "1" };
  const font = { url: "https://fonts.example/a.css" };
  const shop = testAddon("shop", {
    pageElements: [
      {
        name: "cart",
        clientRenderFile: "/plugin/shop/Cart.mjs",
        stylesheet: "/plugin/shop/Cart.css",
        requiredStylesheets: [shared, font],
      },
      {
        name: "price",
        clientRenderFile: "/plugin/shop/Price.mjs",
        stylesheet: "/plugin/shop/Price.css",
        requiredStylesheets: [font, shared, { url: "/plugin/shop/price-only.css?v=2", hash: "2" }],
      },
      { name: "hidden", clientRenderFile: "/plugin/shop/Hidden.mjs", requiredStylesheets: [{ url: "/plugin/shop/hidden.css" }] },
    ],
  });

  const hrefs = (ids: string[]) =>
    [...renderToStaticMarkup(<>{new PageRenderer().stylesheets(ids)}</>).matchAll(/<link [^>]*>/g)].map((link) => [
      /href="([^"]*)"/.exec(link[0])?.[1],
      /data-precedence="([^"]*)"/.exec(link[0])?.[1],
    ]);

  beforeEach(() => nextpressRegistries.elements.register(shop));
  afterEach(() => nextpressRegistries.elements.unregisterAddon(shop.key));

  test("each required URL renders once, in array order then element order, before the element stylesheets", () => {
    expect(hrefs(["shop:cart", "shop:price"])).toEqual([
      ["/plugin/shop/shared.css?v=1", "nextpress-required"],
      ["https://fonts.example/a.css", "nextpress-required"],
      ["/plugin/shop/price-only.css?v=2", "nextpress-required"],
      ["/plugin/shop/Cart.css", "nextpress-addon"],
      ["/plugin/shop/Price.css", "nextpress-addon"],
    ]);
  });

  test("only the rendered elements contribute", () => {
    expect(hrefs(["shop:price"]).map(([href]) => href)).toEqual([
      "https://fonts.example/a.css",
      "/plugin/shop/shared.css?v=1",
      "/plugin/shop/price-only.css?v=2",
      "/plugin/shop/Price.css",
    ]);
  });
});

describe("an element that throws", () => {
  const BOOM = "boom:boom";
  const boom = testAddon("boom", { pageElements: [{ name: "boom" }] });
  const sibling = node(coreElementId("html"), { code: "<p>sibling</p>" });
  const parent: CanvasNode = {
    ...node(coreElementId("container"), {}),
    key: "container-1",
    children: [{ ...node(BOOM, {}), key: "boom-1" }, { ...sibling, key: "html-1" }],
  };

  beforeEach(() => {
    coreElementComponents[BOOM] = {
      component: () => {
        throw new Error("boom");
      },
    };
    nextpressRegistries.elements.register(boom);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    delete coreElementComponents[BOOM];
    nextpressRegistries.elements.unregisterAddon(boom.key);
    vi.restoreAllMocks();
  });

  test("a core element that throws gives no HTML, and its siblings and parent render", async () => {
    const markup = await html([parent]);

    expect(markup).toContain("np-core-container");
    expect(markup).toContain("<p>sibling</p>");
    expect(markup).not.toContain("boom");
  });

  test("an addon element that throws gives no HTML, and the rest of the page renders", async () => {
    registerElement(CLIENT_SRC, () => {
      throw new Error("addon boom");
    });
    const markup = await html([node("test:gallery", { photo: picked() }), sibling]);

    expect(markup).toContain("<p>sibling</p>");
    expect(markup).not.toContain("addon boom");
  });
});

describe("loader failures and the client script", () => {
  const photo = testAddon("loaded", {
    pageElements: [{ name: "photo", clientRenderFile: "/test/photo.js", loadData: "file:/loader.mjs;function:load" }],
  });
  const sibling = node(coreElementId("html"), { code: "<p>sibling</p>" });
  const instance = (key: string, children: CanvasNode[] = []): CanvasNode => ({
    ...node("loaded:photo", {}),
    key,
    children,
  });
  const scriptFor = (id: string) => `data-nextpress-element="${id}"`;

  beforeEach(() => {
    registerElement("/test/photo.js", () => <b>photo</b>);
    nextpressRegistries.elements.register(photo);
    loadInitialData.mockReset();
    loadInitialData.mockResolvedValue(null);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    nextpressRegistries.elements.unregisterAddon(photo.key);
    vi.restoreAllMocks();
  });

  test("an element whose loader throws gives no HTML, and the page around it renders", async () => {
    loadInitialData.mockRejectedValue(new Error("loader down"));

    const markup = await html([sibling, instance("photo-1")]);

    expect(markup).toContain("<p>sibling</p>");
    expect(markup).not.toContain("<b>photo</b>");
  });

  test("the script is left out when every instance of the element failed", async () => {
    loadInitialData.mockRejectedValue(new Error("loader down"));

    const markup = await html([instance("photo-1"), instance("photo-2")]);

    expect(markup).not.toContain(scriptFor("loaded:photo"));
  });

  test("the script stays when one instance of the element rendered", async () => {
    loadInitialData.mockRejectedValueOnce(new Error("loader down"));

    const markup = await html([instance("photo-1"), instance("photo-2")]);

    expect(markup.match(/<b>photo<\/b>/g)).toHaveLength(1);
    expect(markup).toContain(scriptFor("loaded:photo"));
  });

  test("a rendered element sends its script", async () => {
    expect(await html([instance("photo-1")])).toContain(scriptFor("loaded:photo"));
  });

  test("a missing element gives no HTML and no script, and its children are left out", async () => {
    const missing: CanvasNode = { ...node("gone:thing", {}), key: "gone-1", children: [instance("photo-1"), sibling] };

    const markup = await html([missing]);

    expect(markup).not.toContain("<p>sibling</p>");
    expect(markup).not.toContain(scriptFor("loaded:photo"));
    expect(markup).not.toContain(scriptFor("gone:thing"));
  });

  test("an element whose parent failed sends no script", async () => {
    loadInitialData.mockRejectedValue(new Error("loader down"));
    const parentOnly: CanvasNode = { ...instance("photo-1"), children: [{ ...node("test:gallery", {}), key: "gallery-1" }] };

    const markup = await html([parentOnly]);

    expect(markup).not.toContain(scriptFor("test:gallery"));
  });
});
