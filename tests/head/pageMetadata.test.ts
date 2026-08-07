import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  defaultSpecialPageMetadata,
  pageMetadata,
  siteMetadata,
  type PageMetadataInput,
} from "NextPress/head/pageMetadata";
import type { SiteSettings } from "NextPress/head/siteSettings";
import {
  FEATURED_IMAGE_OPTION,
  META_DESCRIPTION_OPTION,
  NO_FOLLOW_OPTION,
  NO_INDEX_OPTION,
  OG_DESCRIPTION_OPTION,
  OG_IMAGE_OPTION,
  OG_TITLE_OPTION,
  TWITTER_CARD_OPTION,
  TWITTER_DESCRIPTION_OPTION,
  TWITTER_IMAGE_OPTION,
  TWITTER_TITLE_OPTION,
} from "NextPress/page-types/commonPageOptions";

const page = { title: "About us" };

// No site URL, so the URL tags are absent unless a test sets one.
const site: SiteSettings = {
  siteName: "Acme",
  slogan: "",
  description: "",
  locale: "en-US",
  twitterHandle: "",
};

const ogBase = { siteName: "Acme", locale: "en_US" };

const picked = (key: string, large?: string) => ({
  mediaId: 1,
  filename: key,
  mimeType: "image/png",
  size: 1,
  alt: null,
  sizes: { full: { key }, ...(large && { large: { key: large } }) },
});

// The input with only what a test changes.
function metadataOf(
  options: PageMetadataInput["options"] = {},
  overrides: Partial<PageMetadataInput> = {}
) {
  return pageMetadata({
    page,
    options,
    path: "/about",
    site,
    ...overrides,
  });
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_R2_PUBLIC_BASE_URL", "");
  vi.stubEnv("R2_PUBLIC_BASE_URL", "https://cdn.acme.test");
});

describe("a tag with no value", () => {
  test("is not written", () => {
    const metadata = metadataOf({});

    expect(metadata.description).toBeUndefined();
    expect(metadata.alternates).toBeUndefined();
    expect(metadata.robots).toBeUndefined();
  });

  test("is not written for an empty string", () => {
    const metadata = metadataOf({
      [META_DESCRIPTION_OPTION]: "",
    });

    expect(metadata.description).toBeUndefined();
    expect(metadata.alternates).toBeUndefined();
  });
});

describe("a tag with a value", () => {
  test("writes the description", () => {
    expect(metadataOf({ [META_DESCRIPTION_OPTION]: "Who we are" }).description).toBe("Who we are");
  });
});

describe("the Facebook tags", () => {
  test("hold only the title when nothing else is set", () => {
    expect(metadataOf().openGraph).toEqual({ ...ogBase, title: "About us" });
  });

  test("use their own values", () => {
    const metadata = metadataOf({
      [META_DESCRIPTION_OPTION]: "Meta text",
      [OG_TITLE_OPTION]: "Share title",
      [OG_DESCRIPTION_OPTION]: "Share text",
      [OG_IMAGE_OPTION]: picked("share.png"),
    });

    expect(metadata.openGraph).toEqual({
      ...ogBase,
      title: "Share title",
      description: "Share text",
      images: [{ url: "https://cdn.acme.test/share.png" }],
    });
  });

  test("fall back to the page title and the meta description", () => {
    const metadata = metadataOf({ [META_DESCRIPTION_OPTION]: "Meta text" });

    expect(metadata.openGraph).toEqual({ ...ogBase, title: "About us", description: "Meta text" });
  });

  test("fall back to the featured image", () => {
    const metadata = metadataOf({ [FEATURED_IMAGE_OPTION]: picked("hero.png") });

    expect(metadata.openGraph?.images).toEqual([{ url: "https://cdn.acme.test/hero.png" }]);
  });

  test("treat an empty field as not set", () => {
    const metadata = metadataOf({ [OG_TITLE_OPTION]: "", [OG_IMAGE_OPTION]: null });

    expect(metadata.openGraph).toEqual({ ...ogBase, title: "About us" });
  });
});

describe("the Twitter tags", () => {
  test("default to the large image card with the page title", () => {
    expect(metadataOf().twitter).toEqual({
      card: "summary_large_image",
      title: "About us",
    });
  });

  test("use their own values", () => {
    const metadata = metadataOf({
      [TWITTER_CARD_OPTION]: "summary",
      [TWITTER_TITLE_OPTION]: "Tweet title",
      [TWITTER_DESCRIPTION_OPTION]: "Tweet text",
      [TWITTER_IMAGE_OPTION]: picked("tweet.png"),
    });

    expect(metadata.twitter).toEqual({
      card: "summary",
      title: "Tweet title",
      description: "Tweet text",
      images: [{ url: "https://cdn.acme.test/tweet.png" }],
    });
  });

  test("fall back to the page title, the meta description and the featured image", () => {
    const metadata = metadataOf({
      [META_DESCRIPTION_OPTION]: "Meta text",
      [FEATURED_IMAGE_OPTION]: picked("hero.png"),
    });

    expect(metadata.twitter).toEqual({
      card: "summary_large_image",
      title: "About us",
      description: "Meta text",
      images: [{ url: "https://cdn.acme.test/hero.png" }],
    });
  });

  test("do not take the Facebook values", () => {
    const metadata = metadataOf({ [OG_TITLE_OPTION]: "Share title" });

    expect(metadata.twitter?.title).toBe("About us");
  });
});

describe("robots", () => {
  test.each([
    ["noindex only", { [NO_INDEX_OPTION]: true }, { index: false }],
    ["nofollow only", { [NO_FOLLOW_OPTION]: true }, { follow: false }],
    ["both", { [NO_INDEX_OPTION]: true, [NO_FOLLOW_OPTION]: true }, { index: false, follow: false }],
  ])("%s", (_label, options, robots) => {
    expect(metadataOf(options).robots).toEqual(robots);
  });

  test("neither flag writes no tag", () => {
    expect(metadataOf({ [NO_INDEX_OPTION]: false, [NO_FOLLOW_OPTION]: false }).robots).toBeUndefined();
  });
});

describe("the URL tags", () => {
  const withUrl = { ...site, siteUrl: "https://acme.test" };

  test("come from the site URL and the served path", () => {
    const metadata = metadataOf({}, { site: withUrl });

    expect(metadata.alternates).toEqual({ canonical: "https://acme.test/about" });
    expect(metadata.openGraph?.url).toBe("https://acme.test/about");
  });

  test("end the home page URL with a slash", () => {
    expect(metadataOf({}, { path: "/", site: withUrl }).alternates).toEqual({ canonical: "https://acme.test/" });
  });

  test("are left out without the site URL", () => {
    const metadata = metadataOf();

    expect(metadata.alternates).toBeUndefined();
    expect(metadata.openGraph?.url).toBeUndefined();
  });
});

describe("the titles", () => {
  test("of the home page are the site name and the slogan", () => {
    const metadata = metadataOf({}, { site: { ...site, slogan: "Best bolts" }, isHome: true });

    expect(metadata.title).toBe("Acme | Best bolts");
    expect(metadata.openGraph?.title).toBe("Acme | Best bolts");
    expect(metadata.twitter?.title).toBe("Acme | Best bolts");
  });

  test("of the home page are the site name alone without a slogan", () => {
    expect(metadataOf({}, { isHome: true }).title).toBe("Acme");
  });

  test("of other pages end with the site name, and the cards hold the page title", () => {
    const metadata = metadataOf();

    expect(metadata.title).toBe("About us | Acme");
    expect(metadata.openGraph?.title).toBe("About us");
    expect(metadata.twitter?.title).toBe("About us");
  });

  test("of a page with a share title use it for the cards only", () => {
    const metadata = metadataOf({}, { page: { title: "All our posts", shareTitle: "Posts" } });

    expect(metadata.title).toBe("All our posts | Acme");
    expect(metadata.openGraph?.title).toBe("Posts");
    expect(metadata.twitter?.title).toBe("Posts");
  });

  test("of an untitled page are the site title", () => {
    const metadata = metadataOf(
      {},
      { page: { title: "" }, site: { ...site, slogan: "Best bolts" } }
    );

    expect(metadata.title).toBe("Acme | Best bolts");
    expect(metadata.openGraph?.title).toBe("Acme | Best bolts");
  });

  test("of a card on the home page still take the card's own value", () => {
    const metadata = metadataOf({ [OG_TITLE_OPTION]: "Share title" }, { isHome: true });

    expect(metadata.openGraph?.title).toBe("Share title");
  });

  test("give og:site_name", () => {
    expect(metadataOf().openGraph?.siteName).toBe("Acme");
  });
});

describe("the descriptions", () => {
  const withDescription = { ...site, description: "Bolts and nuts" };

  test("of the home page fall back to the site description", () => {
    const metadata = metadataOf({}, { site: withDescription, isHome: true });

    expect(metadata.description).toBe("Bolts and nuts");
    expect(metadata.openGraph?.description).toBe("Bolts and nuts");
    expect(metadata.twitter?.description).toBe("Bolts and nuts");
  });

  test("of the home page prefer its own meta description", () => {
    const metadata = metadataOf(
      { [META_DESCRIPTION_OPTION]: "Own text" },
      { site: withDescription, isHome: true }
    );

    expect(metadata.description).toBe("Own text");
    expect(metadata.openGraph?.description).toBe("Own text");
  });

  test("of a card on the home page prefer its own field", () => {
    const metadata = metadataOf(
      { [OG_DESCRIPTION_OPTION]: "Share text" },
      { site: withDescription, isHome: true }
    );

    expect(metadata.openGraph?.description).toBe("Share text");
    expect(metadata.twitter?.description).toBe("Bolts and nuts");
  });

  test("of other pages do not use the site description", () => {
    const metadata = metadataOf({}, { site: withDescription });

    expect(metadata.description).toBeUndefined();
    expect(metadata.openGraph?.description).toBeUndefined();
  });

  test("of the home page are left out when the site description is empty", () => {
    expect(metadataOf({}, { isHome: true }).description).toBeUndefined();
  });
});

describe("the locale and the Twitter handle", () => {
  test("og:locale uses an underscore", () => {
    expect(metadataOf({}, { site: { ...site, locale: "de-AT" } }).openGraph?.locale).toBe("de_AT");
  });

  test("twitter:site starts with @", () => {
    expect(metadataOf({}, { site: { ...site, twitterHandle: "acme" } }).twitter?.site).toBe(
      "@acme"
    );
  });

  test("an empty handle writes no twitter:site", () => {
    expect(metadataOf().twitter?.site).toBeUndefined();
  });
});

describe("the share images", () => {
  const defaultImage = picked("default.png");

  test("fall back to the default share image", () => {
    const metadata = metadataOf({}, { site: { ...site, defaultShareImage: defaultImage } });

    expect(metadata.openGraph?.images).toEqual([{ url: "https://cdn.acme.test/default.png" }]);
    expect(metadata.twitter?.images).toEqual([{ url: "https://cdn.acme.test/default.png" }]);
  });

  test("prefer the featured image to the default share image", () => {
    const metadata = metadataOf(
      { [FEATURED_IMAGE_OPTION]: picked("hero.png") },
      { site: { ...site, defaultShareImage: defaultImage } }
    );

    expect(metadata.openGraph?.images).toEqual([{ url: "https://cdn.acme.test/hero.png" }]);
  });

  test("prefer the card's own image to the featured image", () => {
    const metadata = metadataOf(
      { [OG_IMAGE_OPTION]: picked("share.png"), [FEATURED_IMAGE_OPTION]: picked("hero.png") },
      { site: { ...site, defaultShareImage: defaultImage } }
    );

    expect(metadata.openGraph?.images).toEqual([{ url: "https://cdn.acme.test/share.png" }]);
    expect(metadata.twitter?.images).toEqual([{ url: "https://cdn.acme.test/hero.png" }]);
  });

  test("take the width, the height and the alt text from the large size", () => {
    const image = {
      ...picked("a.png"),
      alt: "A bolt",
      sizes: {
        full: { key: "a.png", width: 4000, height: 3000 },
        large: { key: "a-large.png", width: 1600, height: 1200 },
      },
    };

    expect(metadataOf({ [OG_IMAGE_OPTION]: image }).openGraph?.images).toEqual([
      { url: "https://cdn.acme.test/a-large.png", width: 1600, height: 1200, alt: "A bolt" },
    ]);
  });

  test("take the width and the height from the full size without a large size", () => {
    const image = { ...picked("a.png"), sizes: { full: { key: "a.png", width: 800, height: 600 } } };

    expect(metadataOf({ [TWITTER_IMAGE_OPTION]: image }).twitter?.images).toEqual([
      { url: "https://cdn.acme.test/a.png", width: 800, height: 600 },
    ]);
  });

  test("leave out a missing height, and an empty alt text", () => {
    const image = { ...picked("a.png"), alt: "", sizes: { full: { key: "a.png", width: 800 } } };

    expect(metadataOf({ [OG_IMAGE_OPTION]: image }).openGraph?.images).toEqual([
      { url: "https://cdn.acme.test/a.png", width: 800 },
    ]);
  });
});

describe("a forced noindex", () => {
  test("writes noindex", () => {
    expect(metadataOf({}, { forceNoIndex: true }).robots).toEqual({ index: false });
  });

  test("keeps the page's nofollow option", () => {
    expect(metadataOf({ [NO_FOLLOW_OPTION]: true }, { forceNoIndex: true }).robots).toEqual({
      index: false,
      follow: false,
    });
  });
});

describe("the site metadata", () => {
  test("of the root layout is the site name, the slogan and the description", () => {
    expect(siteMetadata({ ...site, slogan: "Best bolts", description: "Bolts and nuts" })).toEqual({
      title: "Acme | Best bolts",
      description: "Bolts and nuts",
    });
  });

  test("of the root layout has no description when the site has none", () => {
    expect(siteMetadata(site).description).toBeUndefined();
  });

  test("of a special type's default content is its label, the site description and noindex", () => {
    expect(defaultSpecialPageMetadata("Not found", { ...site, description: "Bolts and nuts" })).toEqual({
      title: "Not found | Acme",
      description: "Bolts and nuts",
      robots: { index: false },
    });
  });
});
