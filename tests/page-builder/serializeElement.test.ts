import { afterEach, beforeAll, describe, expect, test } from "vitest";
import { serializeElement } from "NextPress/page-builder/registry/serializeElement";
import { pageElement } from "NextPress/page-builder/pageElements";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { registerCorePageElements, testAddon } from "../helpers/testAddon";

const blog = testAddon("blog", {
  pageElements: [
    {
      name: "commentlist",
      agentDescription: "A list of comments.",
      category: "Engagement",
      clientRenderFile: "/plugin/blog/list.mjs",
      settings: [{ key: "title", type: "text" }],
      styleSettings: [
        { key: "tone", type: "color", cssVariable: "--blog-tone", hoverCssVariable: "--blog-tone-hover" },
        { key: "gap", type: "number", cssVariable: "--blog-gap" },
      ],
    },
  ],
});

function serialized(id: string) {
  const config = pageElement(id);
  if (!config) throw new Error(`${id} is not registered`);
  return serializeElement(id, config);
}

beforeAll(registerCorePageElements);

afterEach(() => {
  nextpressRegistries.elements.unregisterAddon(blog.key);
});

describe("a serialized element", () => {
  test("carries the content fields and the style fields as separate lists, without host fields", () => {
    nextpressRegistries.elements.register(blog);
    const element = serialized("blog:commentlist");

    expect(element.settings.map((field) => field.key)).toEqual(["title"]);
    expect(element.styleSettings.map((field) => field.key)).toEqual(["tone", "gap"]);
  });

  test("marks each style field as per viewport, with a hover value only for a hover variable", () => {
    nextpressRegistries.elements.register(blog);

    expect(serialized("blog:commentlist").styleSettings).toEqual([
      expect.objectContaining({ key: "tone", perViewport: true, hasHover: true }),
      expect.objectContaining({ key: "gap", perViewport: true, hasHover: false }),
    ]);
  });

  test("has two empty lists when the element declares none", () => {
    const element = serialized("core:header");

    expect(element.settings).toEqual([]);
    expect(element.styleSettings).toEqual([]);
  });

  test("keeps the agentDescription of the element", () => {
    nextpressRegistries.elements.register(blog);

    expect(serialized("blog:commentlist").agentDescription).toBe("A list of comments.");
  });

  test("carries the category that the addon declares", () => {
    nextpressRegistries.elements.register(blog);

    expect(serialized("blog:commentlist").category).toBe("Engagement");
  });

  test("gives each core element the category of the spec", () => {
    const categories = Object.fromEntries(
      ["loginform", "resetpasswordform", "container", "header", "footer", "text", "pagecontent"].map(
        (name) => [name, serialized(`core:${name}`).category]
      )
    );

    expect(categories).toEqual({
      loginform: "Authentication",
      resetpasswordform: "Authentication",
      container: "Structural",
      header: "Theme Parts",
      footer: "Theme Parts",
      text: "Basic",
      pagecontent: "Basic",
    });
  });

  test("needs the admin role to place the header and the footer", () => {
    expect(pageElement("core:header")?.requiredRoles).toEqual(["admin"]);
    expect(pageElement("core:footer")?.requiredRoles).toEqual(["admin"]);
  });
});
