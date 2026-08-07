import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PageRenderer from "NextPress/page-builder/PageRenderer";
import { elementRule } from "../../helpers/elementCss";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import type { CanvasNode } from "NextPress/documents/tree";
import { youtubeEmbedUrl, youtubeId, videoSettings } from "NextPress/page-builder/elements/video";
import VideoElement from "NextPress/page-builder/elements/components/VideoElement";
import { loadOptions } from "NextPress/page-builder/registry/optionsLoader";
import { registerCorePageElements } from "../../helpers/testAddon";

// What a visitor's HTML holds for the logo, the menu list and the video.
const options = vi.hoisted(() => ({ values: {} as Record<string, unknown> }));
const menu = vi.hoisted(() => ({ items: [] as unknown[], names: [] as string[] }));

vi.mock("NextPress/page-builder/registry/dataLoader", () => ({ loadInitialData: vi.fn(async () => null) }));
vi.mock("NextPress/site-options/siteOptionsCache", () => ({
  getSiteOption: vi.fn(async (key: string, fallback: unknown) => options.values[key] ?? fallback),
}));
vi.mock("NextPress/menus/getMenu", () => ({ getMenu: vi.fn(async () => menu.items) }));
vi.mock("NextPress/db/queries/menus", () => ({ listMenuNames: vi.fn(async () => menu.names) }));

beforeAll(registerCorePageElements);
beforeEach(() => {
  options.values = {};
  menu.items = [];
  menu.names = [];
});

function node(id: string, settings: Record<string, unknown>): CanvasNode {
  return { key: `${id}-1`, elementId: coreElementId(id), props: {}, settings, children: [] };
}

async function html(id: string, settings: Record<string, unknown> = {}) {
  return renderToStaticMarkup(<>{await new PageRenderer().renderPage([node(id, settings)])}</>);
}

function picture(name: string) {
  return {
    id: name,
    alt: "",
    sizes: { full: { key: `uploads/${name}.png`, width: 200, height: 50 } },
  };
}

describe("logo", () => {
  test("shows nothing when no logo is set", async () => {
    expect(await html("logo")).not.toContain("<img");
  });

  test("one logo is one image that links to the home page", async () => {
    options.values = { "site.logo": picture("light"), "site.name": "Acme" };
    const markup = await html("logo");

    expect(markup.match(/<img/g)).toHaveLength(1);
    expect(markup).toContain('href="/"');
    expect(markup).toContain('alt="Acme"');
  });

  test("a dark logo is a second image that only shows in dark mode", async () => {
    options.values = { "site.logo": picture("light"), "site.logoDark": picture("dark") };
    const markup = await html("logo");

    expect(markup).toContain("light.png");
    expect(markup).toContain("dark.png");
    expect(markup).toContain("dark:hidden");
    expect(markup).toContain("hidden dark:block");
  });

  test("only a dark logo shows for both modes", async () => {
    options.values = { "site.logoDark": picture("dark") };

    expect((await html("logo")).match(/<img/g)).toHaveLength(1);
  });

  test("the image reads the max width and the max height variables", async () => {
    options.values = { "site.logo": picture("light") };
    const markup = await html("logo");

    expect(markup).toContain("np-core-logo__image");
    const rule = elementRule(".np-core-logo__image");
    expect(rule).toContain("max-width: var(--np-logo-max-width)");
    expect(rule).toContain("max-height: var(--np-logo-max-height)");
  });

  test("link off gives the image without a link", async () => {
    options.values = { "site.logo": picture("light") };

    expect(await html("logo", { link: false })).not.toContain("<a ");
  });
});

describe("menu list", () => {
  test("is a list of the links, with a sub menu nested", async () => {
    menu.items = [
      {
        label: "Blog",
        link: "/blog",
        newTab: false,
        children: [{ label: "News", link: "/blog/news", newTab: false, children: [] }],
      },
      { label: "Docs", link: "https://example.test/docs", newTab: true, children: [] },
      { label: "Gone", link: null, newTab: false, children: [] },
    ];
    const markup = await html("menu", { menu: "primary" });

    expect(markup).toMatch(/<ul class="np-core-menu__list"><li><a href="\/blog">Blog<\/a><ul class="np-core-menu__list pl-4"><li><a href="\/blog\/news">News<\/a>/);
    expect(markup).toContain('<a href="https://example.test/docs" target="_blank" rel="noopener noreferrer">Docs</a>');
    expect(markup).toContain("<span>Gone</span>");
  });

  test("an empty menu shows nothing", async () => {
    expect(await html("menu")).not.toContain("<ul");
  });

  test("the menu select lists the stored menu names", async () => {
    menu.names = ["primary", "footer"];

    expect(await loadOptions("core:menuNames")).toEqual([
      { value: "primary", label: "primary" },
      { value: "footer", label: "footer" },
    ]);
  });
});

describe("video", () => {
  test.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://evil.test/watch?v=dQw4w9WgXcQ", undefined],
    ["https://www.youtube.com/watch?v=short", undefined],
    ["javascript:alert(1)", undefined],
    ["not a url", undefined],
    [42, undefined],
  ])("the video id of %s is %s", (link, id) => {
    expect(youtubeId(link)).toBe(id);
  });

  test("the embed uses the no-cookie host, and autoplay is muted", () => {
    expect(youtubeEmbedUrl("dQw4w9WgXcQ", { autoplay: false, loop: false })).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"
    );
    expect(youtubeEmbedUrl("dQw4w9WgXcQ", { autoplay: true, loop: true })).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&mute=1&loop=1&playlist=dQw4w9WgXcQ"
    );
  });

  test("renders one iframe with the title", async () => {
    const markup = await html("video", { url: "https://youtu.be/dQw4w9WgXcQ", title: "Intro" });

    expect(markup).toContain('src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"');
    expect(markup).toContain('title="Intro"');
  });

  test("a link that is not a YouTube link shows nothing", async () => {
    expect(await html("video", { url: "https://evil.test/x" })).not.toContain("<iframe");
  });

  test("the YouTube source plays the link, as an element with no source does", async () => {
    const markup = await html("video", { source: "youtube", url: "https://youtu.be/dQw4w9WgXcQ" });

    expect(markup).toContain("<iframe");
    expect(markup).not.toContain("<video");
  });
});

describe("video from the media library", () => {
  const clip = {
    filename: "clip.mp4",
    mimeType: "video/mp4",
    size: 1000,
    alt: null,
    sizes: { full: { key: "uploads/clip.mp4" } },
  };

  test("plays the file with controls, inline, and loading only the metadata", async () => {
    const markup = await html("video", { source: "media", video: clip });

    expect(markup).toContain("<video");
    expect(markup).toContain("uploads/clip.mp4");
    expect(markup).toContain('controls=""');
    expect(markup).toMatch(/playsinline=""/i);
    expect(markup).toContain('preload="metadata"');
    expect(markup).not.toContain("<iframe");
  });

  test("keeps its own ratio at the full width of its parent", async () => {
    const markup = await html("video", { source: "media", video: clip });

    expect(markup).toContain("w-full");
    expect(markup).toContain("h-auto");
  });

  test("does not autoplay or loop by default", async () => {
    const markup = await html("video", { source: "media", video: clip });

    expect(markup).not.toMatch(/autoplay/i);
    expect(markup).not.toMatch(/ loop=/);
  });

  test("autoplay starts the video muted, and loop repeats it", async () => {
    const markup = await html("video", { source: "media", video: clip, autoplay: true, loop: true });

    expect(markup).toMatch(/autoplay=""/i);
    expect(markup).toContain('muted=""');
    expect(markup).toContain('loop=""');
  });

  test("the title names the video for a screen reader", async () => {
    expect(await html("video", { source: "media", video: clip, title: "Intro" })).toContain('aria-label="Intro"');
  });

  test("without a title, the video has no label", async () => {
    expect(await html("video", { source: "media", video: clip })).not.toContain("aria-label");
  });

  test("ignores a YouTube link that is left in the settings", async () => {
    const markup = await html("video", { source: "media", video: clip, url: "https://youtu.be/dQw4w9WgXcQ" });

    expect(markup).not.toContain("<iframe");
  });

  test("with no file, the public page shows nothing", async () => {
    const markup = await html("video", { source: "media" });

    expect(markup).not.toContain("<video");
    expect(markup).not.toContain("Choose a video");
  });

  test("with no file, the builder asks for a video", () => {
    const markup = renderToStaticMarkup(<VideoElement settings={{ source: "media" }} documentContext="builder" />);

    expect(markup).toContain("Choose a video");
  });

  test("with no link, the builder still asks for a YouTube link", () => {
    const markup = renderToStaticMarkup(<VideoElement settings={{ source: "youtube" }} documentContext="builder" />);

    expect(markup).toContain("Add a YouTube link");
  });

  test("the picker offers video files only", () => {
    const field = videoSettings.find((candidate) => candidate.key === "video");

    expect(field).toMatchObject({ type: "filepicker", mediaTypes: ["video/mp4", "video/webm"] });
  });

  test("YouTube is the default source", () => {
    const field = videoSettings.find((candidate) => candidate.key === "source");

    expect(field).toMatchObject({ type: "select", default: "youtube" });
  });
});
