import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PageRenderer from "NextPress/page-builder/PageRenderer";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import type { CanvasNode } from "NextPress/documents/tree";
import { runWithRequest, type RequestContext } from "NextPress/request-store/requestStore";
import TaxonomyPagesElement from "NextPress/page-builder/elements/components/TaxonomyPagesElement";
import { registerCorePageElements } from "../../helpers/testAddon";

const pageLookup = vi.hoisted(() => ({
  getPagesForTerm: vi.fn(),
  getPagesForTaxonomy: vi.fn(),
}));
vi.mock("NextPress/db/queries/pageLookup", () => pageLookup);

beforeAll(registerCorePageElements);

const base: RequestContext = { requestId: "r1", data: {} };
const termContext = {
  ...base,
  taxonomyName: "category",
  taxonomySlug: "category",
  taxonomyRoot: false as const,
  taxonomyOptions: {},
  termId: 5,
  termSlug: "news",
  termTitle: "News",
  termOptions: {},
  parents: [],
};
const rootContext = { ...base, taxonomyName: "category", taxonomySlug: "category", taxonomyRoot: true as const, taxonomyOptions: {} };

function entry(id: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    slug: `page-${id}`,
    title: `Page ${id}`,
    pageType: "page",
    meta: {},
    publishedAt: new Date("2026-03-05T10:00:00Z"),
    urlPath: `category/news/page-${id}`,
    ...extra,
  };
}

function listing(entries: ReturnType<typeof entry>[], total = entries.length) {
  pageLookup.getPagesForTerm.mockResolvedValue({ entries, total });
  pageLookup.getPagesForTaxonomy.mockResolvedValue({ entries, total });
}

beforeEach(() => {
  pageLookup.getPagesForTerm.mockReset();
  pageLookup.getPagesForTaxonomy.mockReset();
  listing([]);
});

function node(settings: Record<string, unknown> = {}): CanvasNode {
  return { key: "tp-1", elementId: coreElementId("taxonomyPages"), props: {}, settings, children: [] };
}

async function render(
  context: RequestContext | undefined,
  { settings = {}, searchParams = {} as Record<string, string | string[]> } = {}
) {
  const renderer = new PageRenderer();
  const run = async () => {
    const tree = await renderer.renderPage([node(settings)], { params: { slug: ["category", "news"] }, searchParams });
    return renderToStaticMarkup(<>{tree}</>);
  };
  return context ? runWithRequest(context, run) : run();
}

// The text of each pager entry, in order: "[6]" is the current page.
function pager(markup: string): string[] {
  const nav = markup.match(/<nav[\s\S]*?<\/nav>/)?.[0] ?? "";
  return [...nav.matchAll(/<li([^>]*)>([\s\S]*?)<\/li>/g)].map(([, attrs, inner]) => {
    const text = inner.replace(/<[^>]+>/g, "");
    return attrs.includes('aria-current="page"') ? `[${text}]` : text;
  });
}

describe("the pages", () => {
  test("a term archive lists the term and its descendants, each title linking to its page", async () => {
    listing([entry(1), entry(2)]);

    const markup = await render(termContext);

    expect(pageLookup.getPagesForTerm).toHaveBeenCalledWith(5, true, { page: 1, perPage: 20 });
    expect(markup).toContain('<a class="text-primary" href="/category/news/page-1">Page 1</a>');
    expect(markup).toContain('href="/category/news/page-2"');
    expect(markup).toContain('<time dateTime="2026-03-05T10:00:00.000Z"');
    expect(markup).toContain("Mar 5, 2026");
  });

  test("the root lists the pages of the whole taxonomy", async () => {
    listing([entry(1)]);

    await render(rootContext);

    expect(pageLookup.getPagesForTaxonomy).toHaveBeenCalledWith("category", { page: 1, perPage: 20 });
    expect(pageLookup.getPagesForTerm).not.toHaveBeenCalled();
  });

  test("a page with a featured image shows its large file and alt text", async () => {
    const image = {
      id: 9,
      alt: "A cat",
      sizes: { full: { key: "media/cat.jpg", width: 800, height: 600 }, large: { key: "media/cat-large.jpg", width: 400, height: 300 } },
    };
    listing([entry(1, { meta: { "core:featuredImage": image } })]);

    const markup = await render(termContext);

    expect(markup).toContain("cat-large.jpg");
    expect(markup).toContain('alt="A cat"');
    expect(markup).toContain("object-cover");
  });

  test("a page with no featured image shows the placeholder", async () => {
    listing([entry(1)]);

    const markup = await render(termContext);

    expect(markup).not.toContain("<img");
    expect(markup).toContain("<svg");
  });

  test("no pages shows the empty note and no pager", async () => {
    const markup = await render(termContext, { searchParams: { page: "9" } });

    expect(markup).toContain("No pages");
    expect(markup).not.toContain("<nav");
  });
});

describe("the pager", () => {
  test("gaps show on both sides of the current page", async () => {
    listing([entry(1)], 20);

    expect(pager(await render(termContext, { settings: { perPage: 1 }, searchParams: { page: "6" } }))).toEqual([
      "Previous", "1", "…", "4", "5", "[6]", "7", "8", "…", "20", "Next",
    ]);
  });

  test("a gap shows on one side only near an end", async () => {
    listing([entry(1)], 20);

    expect(pager(await render(termContext, { settings: { perPage: 1 }, searchParams: { page: "2" } }))).toEqual([
      "Previous", "1", "[2]", "3", "4", "…", "20", "Next",
    ]);
    expect(pager(await render(termContext, { settings: { perPage: 1 }, searchParams: { page: "20" } }))).toEqual([
      "Previous", "1", "…", "18", "19", "[20]",
    ]);
  });

  test("a short list shows every number and no gap", async () => {
    listing([entry(1)], 5);

    expect(pager(await render(termContext, { settings: { perPage: 1 }, searchParams: { page: "3" } }))).toEqual([
      "Previous", "1", "2", "[3]", "4", "5", "Next",
    ]);
  });

  test("the current page has aria-current and no link, and every other entry links", async () => {
    listing([entry(1)], 3);

    const markup = await render(termContext, { settings: { perPage: 1 }, searchParams: { page: "2" } });

    expect(markup).toContain('<li aria-current="page"');
    expect(markup).not.toMatch(/<a [^>]*>2<\/a>/);
    expect(markup).toMatch(/<a [^>]*href="\/category\/news"[^>]*>Previous<\/a>/);
    expect(markup).toMatch(/<a [^>]*href="\/category\/news\?page=3"[^>]*>3<\/a>/);
  });

  test("a link keeps the other query parameters and changes only page", async () => {
    listing([entry(1)], 3);

    const markup = await render(termContext, {
      settings: { perPage: 1 },
      searchParams: { page: "2", sort: "new", tag: ["a", "b"] },
    });

    expect(markup).toContain('href="/category/news?sort=new&amp;tag=a&amp;tag=b&amp;page=3"');
    expect(markup).toContain('href="/category/news?sort=new&amp;tag=a&amp;tag=b"');
  });

  test("one page has no pager", async () => {
    listing([entry(1), entry(2)], 2);

    expect(await render(termContext)).not.toContain("<nav");
  });

  test("a missing, non-integer or low page reads as page 1", async () => {
    listing([entry(1)]);

    for (const page of [undefined, "abc", "0", "-2", "1.5"]) {
      pageLookup.getPagesForTerm.mockClear();
      await render(termContext, { searchParams: page === undefined ? {} : { page } });
      expect(pageLookup.getPagesForTerm).toHaveBeenCalledWith(5, true, { page: 1, perPage: 20 });
    }
  });
});

describe("pages per screen", () => {
  test("the setting is clamped to 1 to 100", async () => {
    for (const [setting, expected] of [[500, 100], [0, 1], [-4, 1], [12, 12], ["x", 20], [undefined, 20]] as const) {
      pageLookup.getPagesForTerm.mockClear();
      await render(termContext, { settings: { perPage: setting } });
      expect(pageLookup.getPagesForTerm).toHaveBeenCalledWith(5, true, { page: 1, perPage: expected });
    }
  });
});

describe("outside an archive", () => {
  test("the builder shows a note", () => {
    const markup = renderToStaticMarkup(<TaxonomyPagesElement documentContext="builder" initialData={null} />);

    expect(markup).toContain("Shows pages only on a taxonomy archive.");
  });

  test("nothing renders on the public site", async () => {
    const markup = await render({ ...base });

    expect(markup).not.toContain("Shows pages only");
    expect(pageLookup.getPagesForTerm).not.toHaveBeenCalled();
  });
});
