import { afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { pageElement, pageElements } from "NextPress/page-builder/pageElements";
import PageBuilder from "NextPress/page-builder/PageBuilder";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { registerCorePageElements, testAddon } from "../helpers/testAddon";
import { CORE_PAGE_ELEMENTS } from "NextPress/page-builder/elements/corePageElements";
import { acceptsChild } from "NextPress/page-builder/canvas/dragTypes";
import { REGION_ELEMENT_ID } from "NextPress/documents/regions";

const blog = testAddon("blog", {
  pageElements: [{ name: "commentlist", label: "Comments", clientRenderFile: "/plugin/blog/list.mjs" }],
});

beforeAll(registerCorePageElements);

afterEach(() => {
  nextpressRegistries.elements.unregisterAddon(blog.key);
});

test("a core element joins its registered data with its components", () => {
  expect(pageElement(coreElementId("container"))).toMatchObject({
    strategy: "component",
    label: "Container",
    component: expect.any(Function),
    builderModeComponent: expect.any(Function),
  });
});

test("core elements come before addon elements", () => {
  nextpressRegistries.elements.register(blog);

  const ids = pageElements().map(([id]) => id);

  expect(ids.indexOf(coreElementId("footer"))).toBeLessThan(ids.indexOf("blog:commentlist"));
});

test("an addon element activated after the first lookup shows on the next one", () => {
  expect(pageElement("blog:commentlist")).toBeUndefined();

  nextpressRegistries.elements.register(blog);

  expect(pageElement("blog:commentlist")).toMatchObject({ strategy: "client", label: "Comments" });
  expect(pageElements().map(([id]) => id)).toContain("blog:commentlist");
});

test("a config is built once for each registration", () => {
  nextpressRegistries.elements.register(blog);
  const first = pageElement("blog:commentlist");
  expect(pageElement("blog:commentlist")).toBe(first);

  nextpressRegistries.elements.register(
    testAddon("blog", {
      pageElements: [{ name: "commentlist", label: "Comments v2", clientRenderFile: "/plugin/blog/list.mjs" }],
    })
  );

  expect(pageElement("blog:commentlist")).toMatchObject({ label: "Comments v2" });
});

test("a deactivated addon element is gone on the next lookup", () => {
  nextpressRegistries.elements.register(blog);
  pageElement("blog:commentlist");

  nextpressRegistries.elements.unregisterAddon(blog.key);

  expect(pageElement("blog:commentlist")).toBeUndefined();
});

test("a composer offers core and addon elements without registering them", () => {
  nextpressRegistries.elements.register(blog);

  const ids = new PageBuilder().serializeElements().map((element) => element.id);

  expect(ids).toContain(coreElementId("container"));
  expect(ids).toContain("blog:commentlist");
});

test("every core element keeps all its content and style fields at registration", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  registerCorePageElements();

  expect(warn).not.toHaveBeenCalled();
  for (const declared of CORE_PAGE_ELEMENTS) {
    const registered = pageElement(coreElementId(declared.name));
    expect(registered?.settings?.length ?? 0).toBe(declared.settings?.length ?? 0);
    expect(registered?.styleSettings?.length ?? 0).toBe(declared.styleSettings?.length ?? 0);
  }
  warn.mockRestore();
});

describe("element style fields", () => {
  const card = (name: string, cssVariable: string) =>
    testAddon(name, {
      pageElements: [
        {
          name: "card",
          clientRenderFile: `/plugin/${name}/card.mjs`,
          settings: [{ key: "title", type: "text", label: "Title" }],
          styleSettings: [{ key: "tone", type: "color", label: "Tone", cssVariable }],
        },
      ],
    });

  afterEach(() => {
    vi.restoreAllMocks();
    nextpressRegistries.elements.unregisterAddon(card("shop", "--x").key);
  });

  test.each(["--Tone"])(
    "a cssVariable of %j is refused with a logged problem, and the element stays",
    (name) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      nextpressRegistries.elements.register(card("blog", name));

      expect(pageElement("blog:card")?.settings?.map((field) => field.key)).toEqual(["title"]);
      expect(pageElement("blog:card")?.styleSettings).toEqual([]);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('"blog:card" setting "tone"'));
    }
  );

  test("a valid cssVariable is accepted and reaches the page element config", () => {
    nextpressRegistries.elements.register(card("blog", "--blog-tone-2"));

    expect(pageElement("blog:card")?.styleSettings).toContainEqual(
      expect.objectContaining({ key: "tone", cssVariable: "--blog-tone-2", perViewport: true })
    );
  });

  test("two addons can use the same name", () => {
    nextpressRegistries.elements.register(card("blog", "--tone"));
    nextpressRegistries.elements.register(card("shop", "--tone"));

    for (const id of ["blog:card", "shop:card"]) {
      expect(pageElement(id)?.settings?.map((field) => field.key)).toEqual(["title"]);
      expect(pageElement(id)?.styleSettings?.map((field) => field.key)).toEqual(["tone"]);
    }
  });
});

describe("the container", () => {
  const CONTAINER = coreElementId("container");

  test("is a structural core element with the section icon", () => {
    expect(pageElement(CONTAINER)).toMatchObject({
      strategy: "component",
      label: "Container",
      icon: "section",
      elementType: "structural",
      hasChildren: true,
      component: expect.any(Function),
      builderModeComponent: expect.any(Function),
    });
  });

  test("accepts every element, also a container and a region, and a region accepts it but no region", () => {
    const container = pageElement(CONTAINER)!;
    const region = pageElement(REGION_ELEMENT_ID)!;

    for (const child of [CONTAINER, REGION_ELEMENT_ID, coreElementId("image"), "blog:commentlist"]) {
      expect(acceptsChild(container.childrenType ?? "*", child, container.childrenExclude)).toBe(true);
    }
    expect(acceptsChild(region.childrenType ?? "*", CONTAINER, region.childrenExclude)).toBe(true);
    expect(acceptsChild(region.childrenType ?? "*", REGION_ELEMENT_ID, region.childrenExclude)).toBe(false);
  });
});
