import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { ContentField, ElementSettingField, StyleField } from "NextPress/page-builder/element-settings/settingsTypes";

// The registry lives on globalThis, so it survives between test files in one
// process. Cleared per test rather than per file.
function reset() {
  for (const element of nextpressRegistries.elements.values()) {
    nextpressRegistries.elements.unregisterAddon(element.owner);
  }
}

beforeEach(reset);
afterEach(() => vi.restoreAllMocks());

function registerWithSetting(setting: ElementSettingField) {
  nextpressRegistries.elements.register(
    testAddon("widgets", {
      pageElements: [{ name: "slider", settings: [setting] }],
    })
  );
  return nextpressRegistries.elements.get("widgets:slider");
}

describe("repeater declaration check", () => {
  test("a valid repeater is kept", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerWithSetting({
      key: "slides",
      type: "repeater",
      fields: [{ key: "heading", type: "text" }],
    });

    expect(element?.settings?.map((field) => field.key)).toContain("slides");
    expect(warn).not.toHaveBeenCalled();
  });

  test("a repeater with a nested repeater sub-field is dropped", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerWithSetting({
      key: "slides",
      type: "repeater",
      fields: [{ key: "nested", type: "repeater", fields: [] }],
    } as unknown as ElementSettingField);

    expect(element?.settings?.map((field) => field.key)).not.toContain("slides");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test("a repeater with a hidden sub-field is dropped", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerWithSetting({
      key: "slides",
      type: "repeater",
      fields: [{ key: "secret", type: "hidden" }],
    } as unknown as ElementSettingField);

    expect(element?.settings?.map((field) => field.key)).not.toContain("slides");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test("a repeater with two sub-fields of the same key is dropped", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerWithSetting({
      key: "slides",
      type: "repeater",
      fields: [
        { key: "title", type: "text" },
        { key: "title", type: "number" },
      ],
    });

    expect(element?.settings?.map((field) => field.key)).not.toContain("slides");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test("a repeater with a sub-field that declares a refused property is dropped", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerWithSetting({
      key: "slides",
      type: "repeater",
      fields: [{ key: "heading", type: "text", section: "content" } as unknown as { key: string; type: "text" }],
    });

    expect(element?.settings?.map((field) => field.key)).not.toContain("slides");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test("a select sub-field with a loader string is dropped", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerWithSetting({
      key: "slides",
      type: "repeater",
      fields: [{ key: "kind", type: "select", options: "file:options.ts;function:kinds" }],
    } as unknown as ElementSettingField);

    expect(element?.settings?.map((field) => field.key)).not.toContain("slides");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test("a repeater with a cssVariable is dropped", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerWithSetting({
      key: "slides",
      type: "repeater",
      fields: [{ key: "heading", type: "text" }],
      cssVariable: "--slides",
    });

    expect(element?.settings?.map((field) => field.key)).not.toContain("slides");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test("a repeater with hasHover is dropped", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerWithSetting({
      key: "slides",
      type: "repeater",
      fields: [{ key: "heading", type: "text" }],
      hasHover: true,
    });

    expect(element?.settings?.map((field) => field.key)).not.toContain("slides");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test("a repeater whose key is a shared Style tab key is dropped", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerWithSetting({
      key: "padding",
      type: "repeater",
      fields: [{ key: "heading", type: "text" }],
    });

    expect(element?.settings?.map((field) => field.key)).not.toContain("padding");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test("a repeater whose key is the same as another field's key is dropped", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    nextpressRegistries.elements.register(
      testAddon("widgets", {
        pageElements: [
          {
            name: "slider",
            settings: [
              { key: "slides", type: "repeater", fields: [{ key: "heading", type: "text" }] },
              { key: "slides", type: "text" },
            ],
          },
        ],
      })
    );
    const element = nextpressRegistries.elements.get("widgets:slider");

    expect(element?.settings?.filter((field) => field.key === "slides")).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test("two repeaters, or a repeater and a top-level field, may share a sub-field key", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    nextpressRegistries.elements.register(
      testAddon("widgets", {
        pageElements: [
          {
            name: "slider",
            settings: [
              { key: "slides", type: "repeater", fields: [{ key: "title", type: "text" }] },
              { key: "cards", type: "repeater", fields: [{ key: "title", type: "text" }] },
              { key: "title", type: "text" },
            ],
          },
        ],
      })
    );
    const element = nextpressRegistries.elements.get("widgets:slider");

    expect(element?.settings?.map((field) => field.key)).toEqual(
      expect.arrayContaining(["slides", "cards", "title"])
    );
    expect(warn).not.toHaveBeenCalled();
  });
});

function registerElement(declared: { settings?: unknown[]; styleSettings?: unknown[] }) {
  nextpressRegistries.elements.register(
    testAddon("widgets", {
      pageElements: [{ name: "slider", ...declared } as never],
    })
  );
  return nextpressRegistries.elements.get("widgets:slider");
}

const keysOf = (fields: { key: string }[] | undefined) => fields?.map((field) => field.key);

const TITLE = { key: "title", type: "text" };
const TONE = { key: "tone", type: "color", cssVariable: "--w-tone" };

describe("content and style fields", () => {
  test("a valid element keeps both lists apart and logs nothing", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerElement({
      settings: [TITLE],
      styleSettings: [TONE, { key: "size", type: "number", cssVariable: "--w-size", hoverCssVariable: "--w-size-hover" }],
    });

    expect(keysOf(element?.settings)).toEqual(["title"]);
    expect(keysOf(element?.styleSettings)).toEqual(["tone", "size"]);
    expect(warn).not.toHaveBeenCalled();
  });

  test("a style field is per viewport, and has a hover value only with a hover variable", () => {
    const element = registerElement({
      styleSettings: [TONE, { ...TONE, key: "tint", cssVariable: "--w-tint", hoverCssVariable: "--w-tint-hover" }],
    });

    expect(element?.styleSettings).toEqual([
      expect.objectContaining({ key: "tone", perViewport: true, hasHover: false }),
      expect.objectContaining({ key: "tint", perViewport: true, hasHover: true }),
    ]);
  });

  test.each(["cssVariable", "hoverCssVariable", "supportsDarkmode", "tab"])(
    "a content field with %s is refused",
    (property) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const value = property === "supportsDarkmode" ? true : property === "tab" ? "style" : "--w-x";

      const element = registerElement({ settings: [TITLE, { key: "bad", type: "color", [property]: value }] });

      expect(keysOf(element?.settings)).toEqual(["title"]);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(`"widgets:slider" setting "bad": a content field cannot have ${property}`)
      );
    }
  );

  test.each([
    ["no cssVariable", { key: "bad", type: "color" }],
    ["a default", { key: "bad", type: "color", cssVariable: "--w-bad", default: "#fff" }],
    ["a type that is not allowed", { key: "bad", type: "text", cssVariable: "--w-bad" }],
    ["a select with an options loader", { key: "bad", type: "select", cssVariable: "--w-bad", options: "file:o.ts;function:f" }],
  ])("a style field with %s is refused", (_case, field) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerElement({ styleSettings: [TONE, field] });

    expect(keysOf(element?.styleSettings)).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"widgets:slider" setting "bad"'));
  });

  test.each(["--Tone", "tone", "--1tone", "--tone;color:red", "--"])("a variable name of %j is refused", (name) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerElement({ styleSettings: [{ key: "bad", type: "color", cssVariable: name }] });

    expect(element?.styleSettings).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('setting "bad"'));
  });

  test("a hover variable that does not match the pattern is refused", () => {
    const element = registerElement({ styleSettings: [{ ...TONE, hoverCssVariable: "Tone" }] });

    expect(element?.styleSettings).toEqual([]);
  });

  test("a hover variable with a different shape from the variable is refused", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerElement({ styleSettings: [{ ...TONE, hoverCssVariable: { color: "--w-hover" } }] });

    expect(element?.styleSettings).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("different shape"));
  });

  test("a variable name that an earlier field uses is refused, also as a hover variable", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerElement({
      styleSettings: [
        TONE,
        { key: "same", type: "color", cssVariable: "--w-tone" },
        { key: "hov", type: "color", cssVariable: "--w-hov", hoverCssVariable: "--w-other" },
        { key: "clash", type: "color", cssVariable: "--w-other" },
        { key: "own", type: "color", cssVariable: "--w-own", hoverCssVariable: "--w-own" },
        { key: "fine", type: "color", cssVariable: "--w-fine" },
      ],
    });

    expect(keysOf(element?.styleSettings)).toEqual(["tone", "hov", "fine"]);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  test.each([
    ["two content fields", { settings: [TITLE, { key: "title", type: "number" }] }, ["title"], []],
    ["two style fields", { styleSettings: [TONE, { ...TONE, cssVariable: "--w-other" }] }, [], ["tone"]],
    ["a content and a style field", { settings: [{ key: "tone", type: "text" }], styleSettings: [TONE] }, ["tone"], []],
    ["a content field and a host key", { settings: [{ key: "padding", type: "text" }] }, [], []],
    ["a style field and a host key", { styleSettings: [{ key: "opacity", type: "number", cssVariable: "--w-o" }] }, [], []],
    ["a content field and an attribute key", { settings: [{ key: "cssId", type: "text" }] }, [], []],
  ])("a key shared by %s is refused for the later field", (_case, declared, content, style) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerElement(declared);

    expect(keysOf(element?.settings ?? [])).toEqual(content);
    expect(keysOf(element?.styleSettings ?? [])).toEqual(style);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test("a condition of a content field that names a style key is refused", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerElement({
      settings: [TITLE, { key: "gated", type: "text", condition: { terms: [{ name: "tone", value: "#fff" }] } }],
      styleSettings: [TONE],
    });

    expect(keysOf(element?.settings)).toEqual(["title"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('setting "gated": the condition names "tone"'));
  });

  test("a condition of a style field that names a host style key is refused", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const element = registerElement({
      styleSettings: [
        TONE,
        { key: "gated", type: "color", cssVariable: "--w-gated", condition: { terms: [{ terms: [{ name: "opacity", value: 1 }] }] } },
      ],
    });

    expect(keysOf(element?.styleSettings)).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('setting "gated": the condition names "opacity"'));
  });

  test("a condition of a style field that names a content key is accepted", () => {
    const element = registerElement({
      settings: [TITLE],
      styleSettings: [{ ...TONE, condition: { terms: [{ name: "title", value: "a" }] } }],
    });

    expect(keysOf(element?.styleSettings)).toEqual(["tone"]);
  });
});

describe("variable names of a refused field", () => {
  test("a refused content field does not use up its variable name", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    nextpressRegistries.elements.register(
      testAddon("widgets", {
        pageElements: [
          {
            name: "slider",
            settings: [{ key: "label", type: "text", cssVariable: "--w-tone" }],
            styleSettings: [{ key: "tone", type: "color", cssVariable: "--w-tone" }],
          },
        ],
      } as never)
    );

    expect(nextpressRegistries.elements.get("widgets:slider")?.styleSettings?.map((field) => field.key)).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("the field types", () => {
  test("core code cannot give a content field a cssVariable or a style field a default", () => {
    // @ts-expect-error a content field has no cssVariable
    const content: ContentField = { key: "a", type: "text", cssVariable: "--w-a" };
    // @ts-expect-error a style field has no default
    const style: StyleField = { key: "b", type: "color", cssVariable: "--w-b", default: "#000000" };

    expect([content, style]).toHaveLength(2);
  });
});

describe("agentDescription", () => {
  test("an element and its fields keep it, with no warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    nextpressRegistries.elements.register(
      testAddon("widgets", {
        pageElements: [
          {
            name: "badge",
            agentDescription: "A small label.",
            settings: [{ key: "title", type: "text", agentDescription: "The label text." }],
            styleSettings: [
              { key: "tone", type: "color", cssVariable: "--widgets-tone", agentDescription: "The label color." },
            ],
          },
        ],
      })
    );

    const element = nextpressRegistries.elements.get("widgets:badge");

    expect(element?.agentDescription).toBe("A small label.");
    expect(element?.settings?.[0]).toMatchObject({ agentDescription: "The label text." });
    expect(element?.styleSettings?.[0]).toMatchObject({ agentDescription: "The label color." });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("required stylesheets", () => {
  test("an entry without a string url is dropped and reported, a repeated URL is kept once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    nextpressRegistries.elements.register(
      testAddon("widgets", {
        pageElements: [
          {
            name: "slider",
            requiredStylesheets: [
              { url: "/plugin/widgets/a.css?v=1", hash: "1" },
              { url: 7 },
              { url: "https://fonts.example/a.css" },
              { url: "/plugin/widgets/a.css?v=1", hash: "1" },
            ] as never,
          },
        ],
      })
    );

    expect(nextpressRegistries.elements.get("widgets:slider")?.requiredStylesheets).toEqual([
      { url: "/plugin/widgets/a.css?v=1", hash: "1" },
      { url: "https://fonts.example/a.css", hash: "" },
    ]);
    expect(warn).toHaveBeenCalledWith('[nextpress] element "widgets:slider" required stylesheet {"url":7}: no url -- entry dropped');
  });
});
