import { beforeEach, describe, expect, test } from "vitest";
import { mergePageOptions, pageOptionsFor, PageOptionError } from "NextPress/page-types/pageOptionValues";
import {
  FEATURED_IMAGE_OPTION,
  META_DESCRIPTION_OPTION,
  NO_INDEX_OPTION,
} from "NextPress/page-types/commonPageOptions";
import { registerCorePageTypes, testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

beforeEach(() => {
  for (const pageType of nextpressRegistries.pageTypes.declared()) nextpressRegistries.pageTypes.unregisterAddon(pageType.owner);

  nextpressRegistries.pageTypes.register(testAddon("blog", {
    pageTypes: [{ name: "blogPost" }],
    pageOptionGroups: [
      { pageType: "blogPost", name: "seo", label: "SEO" },
    ],
    pageOptions: [
      {
        pageType: "blogPost",
        group: "seo",
        key: "blog:metaTitle",
        type: "text",
        maxLength: 60,
      },
      { pageType: "blogPost", key: "blog:featured", type: "boolean" },
      {
        pageType: "blogPost",
        key: "blog:layout",
        type: "select",
        options: [
          { value: "wide", label: "Wide" },
          { value: "narrow", label: "Narrow" },
        ],
      },
      {
        pageType: "blogPost",
        key: "blog:pad",
        type: "dimensions",
        min: 0,
        max: 64,
        units: ["px"],
      },
    ],
  }));
});

// savePage is a public POST endpoint, so what it writes is decided by the
// declarations rather than by the payload.
describe("what may be written", () => {
  test("an undeclared key is dropped rather than rejected", () => {
    const merged = mergePageOptions("blogPost", {}, {
      "blog:featured": true,
      "blog:sneaky": "evil",
    });

    expect(merged["blog:sneaky"]).toBeUndefined();
    expect(merged["blog:featured"]).toBe(true);
  });

  test("a type declaring nothing writes nothing", () => {
    const merged = mergePageOptions("unknownType", { "a:b": 1 }, { "blog:featured": true });

    expect(merged["blog:featured"]).toBeUndefined();
    expect(merged["a:b"]).toBe(1);
  });

  // The invariant a deactivation depends on: an addon's stored values outlive
  // its declarations, so reactivating restores them.
  test("values an addon no longer declares survive a save", () => {
    const merged = mergePageOptions("blogPost", { "gone:old": "kept" }, {
      "blog:featured": false,
    });

    expect(merged["gone:old"]).toBe("kept");
  });
});

describe("what is refused", () => {
  test.each([
    ["an over-length text", { "blog:metaTitle": "x".repeat(200) }],
    ["an undeclared select option", { "blog:layout": "../../etc" }],
    ["an undeclared dimensions unit", { "blog:pad": { top: 4, unit: "vh" } }],
    ["an out-of-range dimension", { "blog:pad": { top: 9999 } }],
    ["a string smuggled into a dimension", { "blog:pad": { top: "1px;background:url(x)" } }],
  ])("%s throws", (_label, submitted) => {
    expect(() => mergePageOptions("blogPost", {}, submitted)).toThrow(PageOptionError);
  });

  test("a valid value of the same field saves", () => {
    const merged = mergePageOptions("blogPost", {}, {
      "blog:layout": "wide",
      "blog:pad": { top: 8, unit: "px" },
    });

    expect(merged["blog:layout"]).toBe("wide");
    expect(merged["blog:pad"]).toEqual({ top: 8, unit: "px" });
  });
});

describe("the featured image", () => {
  const picked = {
    mediaId: 3,
    filename: "a.png",
    mimeType: "image/png",
    size: 10,
    alt: null,
    sizes: { full: { key: "a.png" } },
  };

  beforeEach(() => {
    registerCorePageTypes();
  });

  test("saves on every page type", () => {
    expect(mergePageOptions("page", {}, { [FEATURED_IMAGE_OPTION]: picked })[FEATURED_IMAGE_OPTION]).toEqual(picked);
    expect(mergePageOptions("blogPost", {}, { [FEATURED_IMAGE_OPTION]: picked })[FEATURED_IMAGE_OPTION]).toEqual(picked);
  });

  test("is cleared by null", () => {
    const merged = mergePageOptions("page", { [FEATURED_IMAGE_OPTION]: picked }, { [FEATURED_IMAGE_OPTION]: null });

    expect(merged[FEATURED_IMAGE_OPTION]).toBeNull();
    expect(pageOptionsFor("page", merged)[FEATURED_IMAGE_OPTION]).toBeUndefined();
  });

  test("refuses a value that is not a picked file", () => {
    expect(() => mergePageOptions("page", {}, { [FEATURED_IMAGE_OPTION]: "a.png" })).toThrow(PageOptionError);
  });
});

describe("the core SEO options", () => {
  beforeEach(() => {
    registerCorePageTypes();
  });

  test("save on every page type", () => {
    const submitted = {
      [META_DESCRIPTION_OPTION]: "Who we are",
      [NO_INDEX_OPTION]: true,
    };

    expect(mergePageOptions("page", {}, submitted)).toEqual(submitted);
    expect(mergePageOptions("blogPost", {}, submitted)).toEqual(submitted);
  });

  test.each([
    ["an over-length meta description", { [META_DESCRIPTION_OPTION]: "x".repeat(501) }],
    ["an unknown Twitter card", { "core:twitterCard": "player" }],
    ["a Facebook image that is not a picked file", { "core:ogImage": "a.png" }],
  ])("%s throws", (_label, submitted) => {
    expect(() => mergePageOptions("page", {}, submitted)).toThrow(PageOptionError);
  });

  test("sit in a tab named SEO", () => {
    const { groups } = nextpressRegistries.pageTypes.optionsFor("page");

    expect(groups.map((group) => group.label)).toEqual(["SEO"]);
    expect(groups[0].fields.map((field) => field.key)).toContain(META_DESCRIPTION_OPTION);
  });
});

// What an addon reads from the request context.
describe("the options a page exposes", () => {
  beforeEach(() => {
    nextpressRegistries.pageTypes.register(testAddon("extra", {
      pageTypes: [],
      pageOptionGroups: [],
      pageOptions: [
        { pageType: "blogPost", key: "extra:internal", type: "hidden" },
        { pageType: "blogPost", key: "extra:tone", type: "text", default: "plain" },
        {
          pageType: "blogPost",
          key: "extra:shown",
          type: "text",
          condition: { terms: [{ name: "blog:featured", value: true }] },
        },
      ],
    }));
  });

  test("holds a declared stored value", () => {
    expect(pageOptionsFor("blogPost", { "blog:layout": "wide" })["blog:layout"]).toBe("wide");
  });

  test("holds the default of an option with no stored value", () => {
    expect(pageOptionsFor("blogPost", {})["extra:tone"]).toBe("plain");
  });

  test("leaves out an undeclared key", () => {
    expect(pageOptionsFor("blogPost", { "core:pageStylesheet": "a.css", "gone:old": 1 })).toEqual({
      "extra:tone": "plain",
    });
  });

  test("leaves out a hidden-type option", () => {
    expect(pageOptionsFor("blogPost", { "extra:internal": 7 })["extra:internal"]).toBeUndefined();
  });

  test("leaves out an option its condition hides", () => {
    const meta = { "extra:shown": "x" };

    expect(pageOptionsFor("blogPost", meta)["extra:shown"]).toBeUndefined();
    expect(pageOptionsFor("blogPost", { ...meta, "blog:featured": true })["extra:shown"]).toBe("x");
  });
});

describe("an option hidden by its condition", () => {
  beforeEach(() => {
    nextpressRegistries.pageTypes.register(testAddon("extra", {
      pageTypes: [],
      pageOptionGroups: [],
      pageOptions: [
        {
          pageType: "blogPost",
          key: "extra:mode",
          type: "select",
          options: [
            { value: "simple", label: "Simple" },
            { value: "custom", label: "Custom" },
          ],
        },
        {
          pageType: "blogPost",
          key: "extra:customTitle",
          type: "text",
          maxLength: 5,
          condition: { terms: [{ name: "extra:mode", value: "custom" }] },
        },
      ],
    }));
  });

  test("is not written and not validated", () => {
    const merged = mergePageOptions("blogPost", {}, { "extra:customTitle": "far too long" });

    expect(merged["extra:customTitle"]).toBeUndefined();
  });

  test("keeps its stored value", () => {
    const merged = mergePageOptions(
      "blogPost",
      { "extra:customTitle": "abc" },
      { "extra:mode": "simple", "extra:customTitle": "new" }
    );

    expect(merged["extra:customTitle"]).toBe("abc");
  });

  test("is written once a submitted value shows it", () => {
    const merged = mergePageOptions("blogPost", {}, {
      "extra:mode": "custom",
      "extra:customTitle": "ok",
    });

    expect(merged["extra:customTitle"]).toBe("ok");
  });

  test("is shown by a stored value too", () => {
    const merged = mergePageOptions(
      "blogPost",
      { "extra:mode": "custom" },
      { "extra:customTitle": "ok" }
    );

    expect(merged["extra:customTitle"]).toBe("ok");
  });

  test("is validated once shown", () => {
    expect(() =>
      mergePageOptions("blogPost", {}, {
        "extra:mode": "custom",
        "extra:customTitle": "far too long",
      })
    ).toThrow(PageOptionError);
  });
});
