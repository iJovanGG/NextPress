import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { treeNodes, type CanvasNode } from "NextPress/documents/tree";
import type { StyleEntry, StyleMap } from "NextPress/documents/styleMap";
import type { ElementSettingField } from "NextPress/page-builder/element-settings/settingsTypes";
import {
  BACKGROUND_VIDEO_BOX,
  backgroundVideoOf,
  builderCss,
  builderCustomCss,
  elementClasses,
  entranceRuleByClass,
  pageCss,
} from "NextPress/page-builder/element-settings/pageCss";
import { typographyToCss } from "NextPress/components/input-controls/typography";
import { isNodeStyleKey, styleFields, withHostSettings } from "NextPress/page-builder/element-settings/styleSettings";
import { VIEWPORTS } from "NextPress/page-builder/viewports";
import { containerSettings, containerStyleSettings } from "NextPress/page-builder/elements/container";

const UUID = "0b5d6c0e-3f7a-4c41-9a51-2f8e1c7d9a10";
const CHILD_UUID = "7a1c2e3f-4b5d-4e6f-8a9b-0c1d2e3f4a5b";
// What a background type other than video writes by itself.
const TYPE_ONLY = `.np-${UUID} { --np-bg-video: none; }`;

function node(
  settings: Record<string, unknown>,
  children: CanvasNode[] = [],
  key = `core:container-${UUID}`
): CanvasNode {
  return { key, elementId: "core:container", props: {}, settings, children };
}

// The page CSS of a tree whose node settings are the Desktop style values, or
// the values for all viewports of the fields that have one.
function cssOf(nodes: CanvasNode[]): string {
  const all = (list: CanvasNode[]): CanvasNode[] => list.flatMap((item) => [item, ...all(item.children)]);
  const entries = (item: CanvasNode, forNodes: boolean) =>
    Object.entries(item.settings).filter(([key]) => isNodeStyleKey(key) === forNodes);
  const desktop = Object.fromEntries(
    all(nodes).map((item) => [item.key, Object.fromEntries(entries(item, false).map(([key, value]) => [key, { value: { default: value } }]))])
  );
  const nodeValues = Object.fromEntries(all(nodes).map((item) => [item.key, Object.fromEntries(entries(item, true))]));
  return pageCss({ viewports: { desktop }, nodes: nodeValues }, treeNodes(nodes));
}

describe("pageCss", () => {
  test("an empty tree gives an empty string", () => {
    expect(cssOf([])).toBe("");
  });

  test("a tree with no style values gives an empty string", () => {
    expect(cssOf([node({ title: "Hello" })])).toBe("");
  });

  test("padding gives one declaration per set side", () => {
    const css = cssOf([
      node({ padding: { top: 10, left: 2, unit: "rem", linked: false } }),
    ]);
    expect(css).toBe(`.np-${UUID} { padding-top: 10rem; padding-left: 2rem; }`);
  });

  test("margin defaults to px and accepts a negative side", () => {
    const css = cssOf([node({ margin: { top: -8, bottom: 4 } })]);
    expect(css).toBe(`.np-${UUID} { margin-top: -8px; margin-bottom: 4px; }`);
  });

  test("typography gives its declarations", () => {
    const css = cssOf([
      node({
        typography: {
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: 18,
          fontWeight: "700",
          fontStyle: "italic",
          textTransform: "uppercase",
          textDecoration: "underline",
          lineHeight: 1.5,
          letterSpacing: 0.1,
          letterSpacingUnit: "em",
          color: "#ff0000",
        },
      }),
    ]);
    expect(css).toBe(
      `.np-${UUID} { font-family: Georgia, 'Times New Roman', serif; font-size: 18px; ` +
        "font-weight: 700; font-style: italic; text-transform: uppercase; " +
        "text-decoration: underline; line-height: 1.5; letter-spacing: 0.1em; " +
        "color: #ff0000; }"
    );
  });

  test("children get their own rules", () => {
    const child = node(
      { padding: { top: 1 } },
      [],
      `blog:comments-${CHILD_UUID}`
    );
    const css = cssOf([node({ padding: { top: 2 } }, [child])]);
    expect(css).toBe(
      `.np-${UUID} { padding-top: 2px; }\n.np-${CHILD_UUID} { padding-top: 1px; }`
    );
  });

  test("an out-of-range side is dropped", () => {
    const css = cssOf([node({ padding: { top: -5, bottom: 401, left: 3 } })]);
    expect(css).toBe(`.np-${UUID} { padding-left: 3px; }`);
  });

  test("a side that is not a finite number is dropped", () => {
    const css = cssOf([
      node({ padding: { top: "5", right: Number.NaN, bottom: Infinity, left: 1 } }),
    ]);
    expect(css).toBe(`.np-${UUID} { padding-left: 1px; }`);
  });

  test("a bad dimension unit drops the whole value", () => {
    expect(cssOf([node({ padding: { top: 5, unit: "px;}body{" } })])).toBe("");
  });

  test("vw and vh are accepted dimension units", () => {
    expect(cssOf([node({ margin: { top: 5, unit: "vh" } })])).toBe(
      `.np-${UUID} { margin-top: 5vh; }`
    );
  });

  test.each([
    ["#abc"],
    ["#aabbcc"],
    ["#aabbccdd"],
    ["rgb(1, 2, 3)"],
    ["hsl(120, 50%, 50%)"],
    ["rebeccapurple"],
    ["var(--color-card)"],
    ["var(--np-2026_alt)"],
  ])("the color %s is kept", (color) => {
    expect(cssOf([node({ typography: { color } })])).toBe(
      `.np-${UUID} { color: ${color}; }`
    );
  });

  test.each([
    ["#abcde"],
    ["rgb(1,2,3);x"],
    ["url(x)"],
    ["red blue"],
    ["var(--color-card, red)"],
    ["var(color-card)"],
    ["var(--)"],
    ["var(--a;}body{)"],
    ["var(--a) red"],
  ])(
    "the color %s is dropped",
    (color) => {
      expect(cssOf([node({ typography: { color } })])).toBe("");
    }
  );

  test("values that are not in the option lists are dropped", () => {
    const css = cssOf([
      node({
        typography: {
          fontWeight: "950",
          fontStyle: "oblique",
          textTransform: "shout",
          textDecoration: "blink",
          fontSize: 14,
        },
      }),
    ]);
    expect(css).toBe(`.np-${UUID} { font-size: 14px; }`);
  });

  test("a typography number with a bad unit or no finite value is dropped", () => {
    const css = cssOf([
      node({
        typography: {
          fontSize: 12,
          fontSizeUnit: "vw",
          lineHeight: Number.NaN,
          letterSpacing: "2",
          fontFamily: "x;}body{",
        },
      }),
    ]);
    expect(css).toBe("");
  });

  describe("size", () => {
    test("each size field writes its property", () => {
      const css = cssOf([
        node({
          width: { size: 50, unit: "%" },
          height: "auto",
          minWidth: { size: 10, unit: "rem" },
          maxWidth: { size: 1200, unit: "px" },
          minHeight: { size: 50, unit: "vh" },
          maxHeight: { size: 90, unit: "vw" },
          aspectRatio: "16/9",
          overflow: "hidden",
        }),
      ]);
      expect(css).toBe(
        `.np-${UUID} { width: 50%; height: auto; min-width: 10rem; max-width: 1200px; ` +
          "min-height: 50vh; max-height: 90vw; aspect-ratio: 16/9; overflow: hidden; }"
      );
    });

    test("auto is dropped where the field does not allow it", () => {
      expect(cssOf([node({ maxWidth: "auto" })])).toBe("");
    });

    test.each([
      ["a bad unit", { size: 10, unit: "px;}body{" }],
      ["a missing unit", { size: 10 }],
      ["a negative size", { size: -1, unit: "px" }],
      ["a size over the maximum", { size: 10001, unit: "px" }],
      ["a size that is not a number", { size: "10", unit: "px" }],
      ["a size that is not finite", { size: Infinity, unit: "px" }],
    ])("a width with %s is dropped", (_case, width) => {
      expect(cssOf([node({ width })])).toBe("");
    });

    test.each([["aspectRatio", "2/1"], ["overflow", "scroll"], ["overflow", "hidden;}body{"]])(
      "the %s value %s is not in its list and is dropped",
      (key, value) => {
        expect(cssOf([node({ [key]: value })])).toBe("");
      }
    );

    test("an old section width of boxed gives no CSS", () => {
      expect(cssOf([node({ width: "boxed", maxWidth: 1024 })])).toBe("");
    });
  });

  describe("position", () => {
    test("each position field writes its property", () => {
      const css = cssOf([
        node({
          position: "fixed",
          inset: { top: 0, right: 20, unit: "px", linked: false },
          zIndex: 50,
          scrollMarginTop: { size: 80, unit: "px" },
        }),
      ]);
      expect(css).toBe(
        `.np-${UUID} { position: fixed; top: 0px; right: 20px; z-index: 50; scroll-margin-top: 80px; }`
      );
    });

    test("an offset that is not set writes nothing, so the default writes no CSS", () => {
      expect(cssOf([node({ inset: { linked: false } })])).toBe("");
      expect(cssOf([node({ inset: { left: -10, unit: "%" } })])).toBe(
        `.np-${UUID} { left: -10%; }`
      );
    });

    test.each([
      ["position", "inherit"],
      ["position", "fixed;}body{"],
      ["zIndex", 1.5],
      ["zIndex", -1000],
      ["zIndex", 10000],
      ["zIndex", "5"],
      ["inset", { top: 10001 }],
      ["inset", { top: 1, unit: "pt" }],
      ["scrollMarginTop", "auto"],
      ["scrollMarginTop", { size: -5, unit: "px" }],
    ])("the %s value %j is dropped", (key, value) => {
      expect(cssOf([node({ [key]: value })])).toBe("");
    });
  });

  describe("flex and grid item", () => {
    test("each item field writes its property", () => {
      const css = cssOf([
        node({
          alignSelf: "center",
          justifySelf: "end",
          order: -2,
          flexGrow: 1,
          flexShrink: 0.5,
          flexBasis: { size: 200, unit: "px" },
          gridColumn: 3,
          gridRow: 12,
        }),
      ]);
      expect(css).toBe(
        `.np-${UUID} { align-self: center; justify-self: end; order: -2; flex-grow: 1; ` +
          "flex-shrink: 0.5; flex-basis: 200px; grid-column: span 3; grid-row: span 12; }"
      );
    });

    test("flex basis allows auto", () => {
      expect(cssOf([node({ flexBasis: "auto" })])).toBe(`.np-${UUID} { flex-basis: auto; }`);
    });

    test.each([
      ["alignSelf", "flex-start"],
      ["justifySelf", "left"],
      ["order", 0.5],
      ["order", 10000],
      ["flexGrow", -1],
      ["flexGrow", 11],
      ["flexShrink", Number.NaN],
      ["gridColumn", 0],
      ["gridColumn", 13],
      ["gridRow", 2.5],
      ["gridRow", "2"],
    ])("the %s value %j is dropped", (key, value) => {
      expect(cssOf([node({ [key]: value })])).toBe("");
    });
  });

  describe("typography group additions", () => {
    test("the new typography fields write their properties", () => {
      const css = cssOf([
        node({
          typography: {
            textAlign: "justify",
            wordSpacing: 2,
            wordSpacingUnit: "px",
            textDecorationColor: "#00ff00",
            textDecorationThickness: 0.1,
            textDecorationThicknessUnit: "em",
            textUnderlineOffset: 4,
            textWrap: "balance",
            whiteSpace: "nowrap",
            wordBreak: "break-all",
          },
        }),
      ]);
      expect(css).toBe(
        `.np-${UUID} { text-align: justify; word-spacing: 2px; text-decoration-color: #00ff00; ` +
          "text-decoration-thickness: 0.1em; text-underline-offset: 4px; text-wrap: balance; " +
          "white-space: nowrap; word-break: break-all; }"
      );
    });

    test("a line clamp writes the 4 clamp declarations", () => {
      expect(cssOf([node({ typography: { lineClamp: 3 } })])).toBe(
        `.np-${UUID} { display: -webkit-box; -webkit-box-orient: vertical; ` +
          "-webkit-line-clamp: 3; overflow: hidden; }"
      );
    });

    test.each([
      ["textAlign", "start"],
      ["textWrap", "nowrap"],
      ["whiteSpace", "break-spaces"],
      ["wordBreak", "auto-phrase"],
      ["textDecorationColor", "red;}body{"],
      ["wordSpacing", "2px"],
      ["lineClamp", 0],
      ["lineClamp", 21],
      ["lineClamp", 2.5],
    ])("the typography %s value %j is dropped", (key, value) => {
      expect(cssOf([node({ typography: { [key]: value } })])).toBe("");
    });

    test("typographyToCss gives the new fields as inline style names", () => {
      expect(typographyToCss({ textAlign: "center", lineClamp: 2 })).toEqual({
        textAlign: "center",
        display: "-webkit-box",
        WebkitBoxOrient: "vertical",
        WebkitLineClamp: "2",
        overflow: "hidden",
      });
    });
  });

  describe("text shadow and stroke", () => {
    test("a text shadow writes x, y, blur and color", () => {
      expect(cssOf([node({ textShadow: { x: 1, y: -2, blur: 4, color: "rgba(0, 0, 0, 0.5)" } })])).toBe(
        `.np-${UUID} { text-shadow: 1px -2px 4px rgba(0, 0, 0, 0.5); }`
      );
    });

    test("a missing number is 0, and a missing color is left out", () => {
      expect(cssOf([node({ textShadow: { y: 2 } })])).toBe(
        `.np-${UUID} { text-shadow: 0px 2px 0px; }`
      );
    });

    test.each([
      [{ x: 101 }],
      [{ blur: -1 }],
      [{ x: "1" }],
      [{ x: 1, color: "red;}body{" }],
      ["1px 1px red"],
    ])("the text shadow %j is dropped", (textShadow) => {
      expect(cssOf([node({ textShadow })])).toBe("");
    });

    test("the text stroke writes the prefixed properties", () => {
      expect(
        cssOf([node({ textStrokeWidth: { size: 1, unit: "px" }, textStrokeColor: "#123456" })])
      ).toBe(`.np-${UUID} { -webkit-text-stroke-width: 1px; -webkit-text-stroke-color: #123456; }`);
    });

    test.each([
      ["textStrokeWidth", { size: 21, unit: "px" }],
      ["textStrokeWidth", { size: 1, unit: "%" }],
      ["textStrokeColor", "red;}body{"],
    ])("the %s value %j is dropped", (key, value) => {
      expect(cssOf([node({ [key]: value })])).toBe("");
    });
  });

  describe("background", () => {
    test("each type writes whether the background video shows", () => {
      expect(cssOf([node({ backgroundType: "video" })])).toBe(`.np-${UUID} { --np-bg-video: block; }`);
      expect(cssOf([node({ backgroundType: "none" })])).toBe(TYPE_ONLY);
      expect(cssOf([node({ backgroundType: "movie" })])).toBe("");
    });

    test("the video overlay color is written for a video and refused when unsafe", () => {
      expect(cssOf([node({ backgroundType: "video", backgroundVideoOverlay: "rgba(0, 0, 0, 0.5)" })])).toBe(
        `.np-${UUID} { --np-bg-video: block; --np-bg-video-overlay: rgba(0, 0, 0, 0.5); }`
      );
      expect(cssOf([node({ backgroundType: "image", backgroundVideoOverlay: "#000" })])).toBe(TYPE_ONLY);
      expect(cssOf([node({ backgroundType: "video", backgroundVideoOverlay: "red;}body{" })])).toBe(
        `.np-${UUID} { --np-bg-video: block; }`
      );
    });

    test("a background color is checked like the text color", () => {
      expect(cssOf([node({ backgroundColor: "#fafafa" })])).toBe(
        `.np-${UUID} { background-color: #fafafa; }`
      );
      expect(cssOf([node({ backgroundColor: "red;}body{" })])).toBe("");
    });

    test("a linear gradient writes the angle, the colors and the stops", () => {
      const css = cssOf([
        node({
          backgroundType: "gradient",
          backgroundGradient: { angle: 90, from: "#ff0000", fromStop: 10, to: "blue" },
        }),
      ]);
      expect(css).toBe(
        `.np-${UUID} { --np-bg-video: none; background-image: linear-gradient(90deg, #ff0000 10%, blue 100%); }`
      );
    });

    test("a radial gradient has no angle", () => {
      const css = cssOf([
        node({
          backgroundType: "gradient",
          backgroundGradient: { type: "radial", angle: 45, from: "white", to: "black", toStop: 80 },
        }),
      ]);
      expect(css).toBe(
        `.np-${UUID} { --np-bg-video: none; background-image: radial-gradient(circle, white 0%, black 80%); }`
      );
    });

    test("a blend mode is written for a gradient or an image, and only from the list", () => {
      const gradient = { from: "white", to: "black" };
      expect(cssOf([node({ backgroundType: "gradient", backgroundGradient: gradient, backgroundBlendMode: "multiply" })])).toBe(
        `.np-${UUID} { --np-bg-video: none; background-image: linear-gradient(180deg, white 0%, black 100%); background-blend-mode: multiply; }`
      );
      expect(cssOf([node({ backgroundType: "gradient", backgroundBlendMode: "red;}body{" })])).toBe(TYPE_ONLY);
    });

    test("a blend mode writes nothing when the type is none", () => {
      expect(cssOf([node({ backgroundBlendMode: "multiply" })])).toBe("");
    });

    test("a gradient writes nothing unless the type is gradient", () => {
      const gradient = { from: "white", to: "black" };
      expect(cssOf([node({ backgroundGradient: gradient })])).toBe("");
      expect(cssOf([node({ backgroundType: "image", backgroundGradient: gradient })])).toBe(TYPE_ONLY);
    });

    test.each([
      [{ to: "black" }],
      [{ from: "white", to: "red;}body{" }],
      [{ from: "white", to: "black", angle: 361 }],
      [{ from: "white", to: "black", fromStop: -1 }],
      [{ from: "white", to: "black", toStop: 101 }],
      [{ from: "white", to: "black", type: "conic" }],
    ])("the gradient %j is dropped", (backgroundGradient) => {
      expect(cssOf([node({ backgroundType: "gradient", backgroundGradient })])).toBe(TYPE_ONLY);
    });

    test("a text clip also writes the prefixed property", () => {
      expect(cssOf([node({ backgroundClip: "text" })])).toBe(
        `.np-${UUID} { -webkit-background-clip: text; background-clip: text; }`
      );
      expect(cssOf([node({ backgroundClip: "padding-box" })])).toBe(
        `.np-${UUID} { background-clip: padding-box; }`
      );
      expect(cssOf([node({ backgroundClip: "text;}body{" })])).toBe("");
    });
  });

  describe("background image", () => {
    const BASE = "https://media.test";

    beforeEach(() => {
      vi.stubEnv("NEXT_PUBLIC_R2_PUBLIC_BASE_URL", BASE);
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    const sizes = {
      full: { key: "2026/10/a/original.jpg", width: 2400, height: 1600 },
      large: { key: "2026/10/a/large.webp", width: 1200, height: 800 },
      thumb: { key: "2026/10/a/thumb.webp", width: 400, height: 267 },
    };

    function image(extra: Record<string, unknown> = {}, imageSizes: Record<string, unknown> = sizes) {
      return node({
        backgroundType: "image",
        backgroundImage: { filename: "a.jpg", mimeType: "image/jpeg", size: 1, alt: null, sizes: imageSizes },
        ...extra,
      });
    }

    test("the full file is the base unless another is chosen", () => {
      expect(cssOf([image()])).toBe(
        `.np-${UUID} { --np-bg-video: none; background-image: url("${BASE}/2026/10/a/original.jpg"); }`
      );
    });

    test("the url() fallback comes first, then image-set from the base up", () => {
      expect(cssOf([image({ backgroundBaseSize: "large" })])).toBe(
        `.np-${UUID} { --np-bg-video: none; background-image: url("${BASE}/2026/10/a/large.webp"); ` +
          `background-image: image-set(url("${BASE}/2026/10/a/large.webp") 1x, ` +
          `url("${BASE}/2026/10/a/original.jpg") 2x); }`
      );
    });

    test("smaller sizes are not used, and the densities come from the widths", () => {
      expect(cssOf([image({ backgroundBaseSize: "thumb" })])).toBe(
        `.np-${UUID} { --np-bg-video: none; background-image: url("${BASE}/2026/10/a/thumb.webp"); ` +
          `background-image: image-set(url("${BASE}/2026/10/a/thumb.webp") 1x, ` +
          `url("${BASE}/2026/10/a/large.webp") 3x, url("${BASE}/2026/10/a/original.jpg") 6x); }`
      );
    });

    test("a density that is not whole is rounded to 2 places", () => {
      const css = cssOf([
        image({ backgroundBaseSize: "large" }, { ...sizes, full: { ...sizes.full, width: 2560 } }),
      ]);
      expect(css).toContain(`url("${BASE}/2026/10/a/original.jpg") 2.13x)`);
    });

    test("full is the base when the file has no base size", () => {
      expect(
        cssOf([image({ backgroundBaseSize: "large" }, { full: sizes.full, thumb: sizes.thumb })])
      ).toBe(
        `.np-${UUID} { --np-bg-video: none; background-image: url("${BASE}/2026/10/a/original.jpg"); }`
      );
    });

    test("one usable size, such as an SVG with no width, gives only the url() line", () => {
      expect(cssOf([image({}, { full: { key: "2026/10/b/original.svg" } })])).toBe(
        `.np-${UUID} { --np-bg-video: none; background-image: url("${BASE}/2026/10/b/original.svg"); }`
      );
    });

    test.each([
      ['2026/10/a/x".jpg'],
      ["2026/10/a/x).jpg"],
      ["2026/10/../../x.jpg"],
      ["/2026/x.jpg"],
      ["2026\\x.jpg"],
    ])("a base key %s that is not safe is dropped", (key) => {
      expect(cssOf([image({}, { full: { key, width: 100 } })])).toBe(TYPE_ONLY);
    });

    test("a larger size with an unsafe key is left out of image-set", () => {
      const css = cssOf([image({ backgroundBaseSize: "full" }, { full: sizes.full })]);
      expect(css).toBe(`.np-${UUID} { --np-bg-video: none; background-image: url("${BASE}/2026/10/a/original.jpg"); }`);
      const unsafe = cssOf([
        image({ backgroundBaseSize: "large" }, { large: sizes.large, full: { key: 'x".jpg', width: 2400 } }),
      ]);
      expect(unsafe).toBe(`.np-${UUID} { --np-bg-video: none; background-image: url("${BASE}/2026/10/a/large.webp"); }`);
    });

    test("the image writes nothing unless the type is image", () => {
      expect(cssOf([image({ backgroundType: "gradient" })])).toBe(TYPE_ONLY);
    });

    test("the image details write their properties only when an image is set", () => {
      const details = {
        backgroundPosition: "top left",
        backgroundSize: "cover",
        backgroundRepeat: "no-repeat",
        backgroundAttachment: "fixed",
      };
      expect(cssOf([image(details, { full: { key: "a/b.svg" } })])).toBe(
        `.np-${UUID} { --np-bg-video: none; background-image: url("${BASE}/a/b.svg"); background-position: top left; ` +
          "background-size: cover; background-repeat: no-repeat; background-attachment: fixed; }"
      );
      expect(cssOf([node({ backgroundType: "image", ...details })])).toBe(TYPE_ONLY);
    });

    test.each([
      ["backgroundBaseSize", "huge"],
      ["backgroundPosition", "50% 50%"],
      ["backgroundSize", "100px"],
      ["backgroundRepeat", "space"],
      ["backgroundAttachment", "fixed;}body{"],
    ])("the %s value %s is dropped", (key, value) => {
      const css = cssOf([image({ [key]: value }, { full: { key: "a/b.svg" } })]);
      if (key === "backgroundBaseSize") expect(css).toBe(TYPE_ONLY);
      else expect(css).toBe(`.np-${UUID} { --np-bg-video: none; background-image: url("${BASE}/a/b.svg"); }`);
    });

    test("a background video gives its URLs and the box class, but only for a safe video file", () => {
      const file = (mimeType: string, key: string, extra = {}) => ({ filename: "a", mimeType, size: 1, alt: null, sizes: { full: { key }, ...extra } });
      const video = file("video/mp4", "2026/10/v/clip.mp4");
      const poster = file("image/jpeg", "2026/10/p/original.jpg", { large: { key: "2026/10/p/large.webp" } });

      expect(backgroundVideoOf({ settings: { backgroundVideo: video, backgroundVideoPoster: poster } })).toEqual({
        src: `${BASE}/2026/10/v/clip.mp4`,
        poster: `${BASE}/2026/10/p/large.webp`,
      });
      expect(backgroundVideoOf({ settings: { backgroundVideo: video, backgroundVideoPoster: video } })?.poster).toBeUndefined();
      expect(backgroundVideoOf({ settings: { backgroundVideo: poster } })).toBeUndefined();
      expect(backgroundVideoOf({ settings: { backgroundVideo: file("video/mp4", 'x".mp4') } })).toBeUndefined();

      const classes = (settings: Record<string, unknown>) => elementClasses({ key: `core:container-${UUID}`, elementId: "core:container", settings });
      expect(classes({ backgroundVideo: video })).toContain(BACKGROUND_VIDEO_BOX);
      expect(classes({})).not.toContain(BACKGROUND_VIDEO_BOX);
    });

    test("parallax writes its variable, but not with a fixed attachment or out of range", () => {
      const full = { full: { key: "a/b.svg" } };
      expect(cssOf([image({ backgroundParallax: 40 }, full)])).toContain(
        "--np-parallax: 40; background-size: auto calc(100% + 0.4 * (100vh + 100%)); --np-parallax-name: np-parallax; " +
          "animation: var(--np-parallax-name) auto linear both; animation-timeline: view();"
      );
      expect(cssOf([image({ backgroundParallax: 0 }, full)])).not.toContain("animation");
      expect(cssOf([image({ backgroundParallax: 40, backgroundAttachment: "fixed" }, full)])).not.toContain(
        "--np-parallax"
      );
      expect(cssOf([image({ backgroundParallax: 101 }, full)])).not.toContain("--np-parallax");
    });

    test("an entrance animation joins the parallax to its list", () => {
      const full = { full: { key: "a/b.svg" } };
      const css = cssOf([image({ backgroundParallax: 40, animationName: "fade-in", animationPlay: "scroll" }, full)]);
      expect(css).toContain(
        "animation-name: np-fade-in, var(--np-parallax-name, none); animation-timing-function: ease-out, linear; " +
          "animation-fill-mode: backwards, both; animation-duration: 600ms, 1ms; animation-delay: 0ms, 0ms; " +
          "animation-play-state: paused, running; --np-entrance-offset: 15; animation-timeline: auto, view(); }"
      );
      expect(cssOf([image({ animationName: "fade-in" }, full)])).not.toContain("parallax");
    });

    test("parallax writes the ratio of the shown file when it has a size", () => {
      const sized = { full: { key: "a/b.jpg", width: 2000, height: 1000 }, large: { key: "a/c.jpg", width: 300, height: 300 } };
      expect(cssOf([image({ backgroundParallax: 40 }, sized)])).toContain("--np-parallax-ratio: 2;");
      expect(cssOf([image({ backgroundParallax: 40, backgroundBaseSize: "large" }, sized)])).toContain(
        "--np-parallax-ratio: 1;"
      );
      expect(cssOf([image({ backgroundParallax: 40 }, { full: { key: "a/b.svg" } })])).not.toContain("ratio");
    });
  });

  describe("border", () => {
    test("each border field writes its property", () => {
      const css = cssOf([
        node({
          borderStyle: "dashed",
          borderWidth: { bottom: 2, unit: "px", linked: false },
          borderColor: "#cccccc",
          borderRadius: { top: 8, right: 8, unit: "px", linked: false },
          outlineStyle: "solid",
          outlineWidth: { size: 2, unit: "px" },
          outlineColor: "blue",
          outlineOffset: { size: -1, unit: "px" },
        }),
      ]);
      expect(css).toBe(
        `.np-${UUID} { border-style: dashed; border-bottom-width: 2px; border-color: #cccccc; ` +
          "border-top-left-radius: 8px; border-top-right-radius: 8px; outline-style: solid; " +
          "outline-width: 2px; outline-color: blue; outline-offset: -1px; }"
      );
    });

    test("the radius sides map to the corners clockwise from the top left", () => {
      const css = cssOf([node({ borderRadius: { top: 1, right: 2, bottom: 3, left: 4, unit: "%" } })]);
      expect(css).toBe(
        `.np-${UUID} { border-top-left-radius: 1%; border-top-right-radius: 2%; ` +
          "border-bottom-right-radius: 3%; border-bottom-left-radius: 4%; }"
      );
    });

    test.each([
      ["borderStyle", "wavy"],
      ["borderWidth", { top: 101 }],
      ["borderWidth", { top: 1, unit: "%" }],
      ["borderColor", "red;}body{"],
      ["borderRadius", { top: -1 }],
      ["outlineStyle", "auto"],
      ["outlineWidth", { size: 1, unit: "%" }],
      ["outlineColor", "url(x)"],
      ["outlineOffset", { size: 101, unit: "px" }],
    ])("the %s value %j is dropped", (key, value) => {
      expect(cssOf([node({ [key]: value })])).toBe("");
    });
  });

  describe("effects", () => {
    test("opacity, box shadow, blend mode and isolation write their properties", () => {
      const css = cssOf([
        node({
          opacity: 0.5,
          boxShadow: { x: 0, y: 4, blur: 12, spread: -2, color: "rgba(0, 0, 0, 0.2)", inset: true },
          mixBlendMode: "multiply",
          isolation: "isolate",
        }),
      ]);
      expect(css).toBe(
        `.np-${UUID} { opacity: 0.5; box-shadow: inset 0px 4px 12px -2px rgba(0, 0, 0, 0.2); ` +
          "mix-blend-mode: multiply; isolation: isolate; }"
      );
    });

    test("a box shadow with only some parts fills the rest with 0", () => {
      expect(cssOf([node({ boxShadow: { blur: 8 } })])).toBe(
        `.np-${UUID} { box-shadow: 0px 0px 8px 0px; }`
      );
    });

    test.each([
      ["opacity", 1.5],
      ["opacity", -0.1],
      ["opacity", "0.5"],
      ["boxShadow", { spread: 101 }],
      ["boxShadow", { x: 1, color: "red;}body{" }],
      ["boxShadow", { x: 1, inset: "yes" }],
      ["mixBlendMode", "plus-lighter"],
      ["isolation", "isolate;}body{"],
    ])("the %s value %j is dropped", (key, value) => {
      expect(cssOf([node({ [key]: value })])).toBe("");
    });
  });

  describe("transform", () => {
    test("only the set parts are written, in a fixed order, with the origin", () => {
      const css = cssOf([
        node({
          transform: {
            skewY: 5,
            scale: 1.2,
            moveX: { size: 10, unit: "px" },
            rotate: -15,
            origin: "top left",
          },
        }),
      ]);
      expect(css).toBe(
        `.np-${UUID} { transform: translateX(10px) rotate(-15deg) scale(1.2) skewY(5deg); ` +
          "transform-origin: top left; }"
      );
    });

    test("an origin alone writes only the origin", () => {
      expect(cssOf([node({ transform: { origin: "center" } })])).toBe(
        `.np-${UUID} { transform-origin: center; }`
      );
    });

    test.each([
      [{ rotate: 361 }],
      [{ scale: -1 }],
      [{ skewX: 90 }],
      [{ moveY: { size: 5, unit: "pt" } }],
      [{ moveY: "auto" }],
      [{ moveX: { size: 2001, unit: "px" } }],
      [{ rotate: 10, origin: "middle" }],
      [{ rotate: "10" }],
    ])("the transform %j is dropped", (transform) => {
      expect(cssOf([node({ transform })])).toBe("");
    });
  });

  describe("filter and backdrop filter", () => {
    test("each writes only its set parts", () => {
      const css = cssOf([
        node({
          filter: { blur: 2, saturation: 150, hue: 90 },
          backdropFilter: { blur: 12, brightness: 110, contrast: 90 },
        }),
      ]);
      expect(css).toBe(
        `.np-${UUID} { filter: blur(2px) saturate(150%) hue-rotate(90deg); ` +
          "backdrop-filter: blur(12px) brightness(110%) contrast(90%); }"
      );
    });

    test.each([
      [{ blur: -1 }],
      [{ blur: 101 }],
      [{ brightness: 401 }],
      [{ hue: -361 }],
      [{ contrast: "90" }],
      [{}],
    ])("the filter %j is dropped", (value) => {
      expect(cssOf([node({ filter: value, backdropFilter: value })])).toBe("");
    });
  });

  describe("behavior", () => {
    test("each behavior field writes its property", () => {
      const css = cssOf([
        node({ cursor: "not-allowed", pointerEvents: "none", userSelect: "all", visibility: "hidden" }),
      ]);
      expect(css).toBe(
        `.np-${UUID} { cursor: not-allowed; pointer-events: none; user-select: all; visibility: hidden; }`
      );
    });

    test.each([
      ["cursor", "url(x.png), auto"],
      ["cursor", "crosshair"],
      ["pointerEvents", "visiblePainted"],
      ["userSelect", "contain"],
      ["visibility", "collapse"],
    ])("the %s value %s is dropped", (key, value) => {
      expect(cssOf([node({ [key]: value })])).toBe("");
    });
  });

  describe("custom CSS", () => {
    test("this becomes the node class, after the node rule", () => {
      const css = cssOf([
        node({ padding: { top: 1 }, customCss: "this:hover { opacity: 0.8; }\nthis > p, this.x { color: red; }" }),
      ]);
      expect(css).toBe(
        `.np-${UUID} { padding-top: 1px; }\n` +
          `.np-${UUID}:hover { opacity: 0.8; }\n.np-${UUID} > p, .np-${UUID}.x { color: red; }`
      );
    });

    test("this is changed only in selectors, as a whole word", () => {
      const css = cssOf([
        node({
          customCss:
            'this::after { content: "this"; } this .this, this #this, this thistle, this [title="this"] { color: red; }',
        }),
      ]);
      expect(css).toBe(
        `.np-${UUID}::after { content: "this"; } ` +
          `.np-${UUID} .this, .np-${UUID} #this, .np-${UUID} thistle, .np-${UUID} [title="this"] { color: red; }`
      );
    });

    test("nested rules and @keyframes steps need no this", () => {
      const customCss = "this { & p { margin: 0; } } @keyframes pulse { from { opacity: 0; } to { opacity: 1; } }";
      expect(cssOf([node({ customCss })])).toBe(
        `.np-${UUID} { & p { margin: 0; } } @keyframes pulse { from { opacity: 0; } to { opacity: 1; } }`
      );
    });

    test("a comma inside :is() or quotes does not start a new selector", () => {
      const customCss = 'this:is(.a, .b), this[title="x, y"] { color: red; }';
      expect(cssOf([node({ customCss })])).toBe(
        `.np-${UUID}:is(.a, .b), .np-${UUID}[title="x, y"] { color: red; }`
      );
    });

    test("this inside an at-rule block is changed, and the at-rule prelude is kept", () => {
      const css = cssOf([node({ customCss: "@media (max-width: 600px) { this { display: none; } }" })]);
      expect(css).toBe(`@media (max-width: 600px) { .np-${UUID} { display: none; } }`);
    });

    test.each([
      ["a global rule", "body { margin: 0; }"],
      ["a selector after this in a list", "this, p { color: red; }"],
      ["a rule inside @media", "@media print { p { display: none; } }"],
      ["a longer word", "thistle { color: red; }"],
      ["this after another selector", ".x this { color: red; }"],
      ["an empty selector", "this, { color: red; }"],
    ])("CSS with %s that does not begin with this is dropped", (_case, customCss) => {
      expect(cssOf([node({ customCss })])).toBe("");
    });

    test.each([
      ["an open block", "this { color: red;"],
      ["a stray }", "} body { display: none; }"],
      ["an open comment", "this { color: red; } /*"],
      ["an open string", 'this::after { content: "x; }'],
      ["a declaration outside a rule", "color: red;"],
      ["a declaration with no ; at the end", "this { color: red; } color: red"],
      ["</style", "this { color: red; } </style><script>"],
    ])("CSS with %s is dropped, so it cannot change other rules", (_case, customCss) => {
      expect(cssOf([node({ customCss })])).toBe("");
    });

    test("an empty or non-string value writes nothing", () => {
      expect(cssOf([node({ customCss: "   " }), node({ customCss: 42 })])).toBe("");
    });
  });

  test("the input is the style map, not the settings of the nodes", () => {
    const styles: StyleMap = { viewports: { desktop: { [`core:container-${UUID}`]: { padding: { value: { default: { top: 3 } } } } } } };
    expect(pageCss(styles, [{ key: `core:container-${UUID}`, elementId: "core:container" }])).toBe(`.np-${UUID} { padding-top: 3px; }`);
  });

  test("a node key that is not in the tree is ignored", () => {
    const styles: StyleMap = { viewports: { desktop: { [`core:container-${UUID}`]: { padding: { value: { default: { top: 3 } } } } } } };
    expect(pageCss(styles, [{ key: `core:container-${CHILD_UUID}`, elementId: "core:container" }])).toBe("");
  });

  test("the rules follow the order of the node keys", () => {
    const styles: StyleMap = {
      viewports: {
        desktop: {
          [`a-${UUID}`]: { padding: { value: { default: { top: 1 } } } },
          [`b-${CHILD_UUID}`]: { padding: { value: { default: { top: 2 } } } },
        },
      },
    };
    expect(pageCss(styles, [{ key: `b-${CHILD_UUID}`, elementId: "b" }, { key: `a-${UUID}`, elementId: "a" }])).toBe(
      `.np-${CHILD_UUID} { padding-top: 2px; }\n.np-${UUID} { padding-top: 1px; }`
    );
  });

  test("a node with no uuid still contributes its children's rules", () => {
    const child = node({ padding: { top: 1 } }, [], `blog:comments-${CHILD_UUID}`);
    expect(cssOf([node({ padding: { top: 4 } }, [child], "legacy")])).toBe(
      `.np-${CHILD_UUID} { padding-top: 1px; }`
    );
  });
});

describe("viewports", () => {
  const KEY = `core:container-${UUID}`;
  const NODES = [{ key: KEY, elementId: "core:container" }];
  const RULE = `.np-${UUID}`;

  const scoped = (css: string) => `@scope (.np-canvas) to ([data-builder-ui]) {\n${css}\n}`;

  // The builder CSS of each viewport, from Desktop to Mobile.
  const canvasTexts = (map: StyleMap) => VIEWPORTS.map((_viewport, index) => builderCss(map, NODES, index));

  // One node with the given values on each viewport.
  function styles(byViewport: Record<string, Record<string, unknown>>): StyleMap {
    return {
      viewports: Object.fromEntries(
        Object.entries(byViewport).map(([id, values]) => [
          id,
          { [KEY]: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value: { default: value } }])) },
        ])
      ),
    };
  }

  test("the Desktop rules come first, then one media query per viewport from widest to narrowest", () => {
    const css = pageCss(
      styles({
        mobile: { padding: { top: 4 } },
        desktop: { padding: { top: 1 } },
        tablet: { padding: { top: 3 } },
        notebook: { padding: { top: 2 } },
      }),
      NODES
    );
    expect(css).toBe(
      [
        `${RULE} { padding-top: 1px; }`,
        `@media (max-width: 1366px) {\n${RULE} { padding-top: 2px; }\n}`,
        `@media (max-width: 1024px) {\n${RULE} { padding-top: 3px; }\n}`,
        `@media (max-width: 767px) {\n${RULE} { padding-top: 4px; }\n}`,
      ].join("\n")
    );
  });

  test("a viewport writes only the parts of its own value", () => {
    const css = pageCss(styles({ desktop: { padding: { top: 1, left: 2 } }, tablet: { padding: { top: 5 } } }), NODES);
    expect(css).toBe(
      `${RULE} { padding-top: 1px; padding-left: 2px; }\n@media (max-width: 1024px) {\n${RULE} { padding-top: 5px; }\n}`
    );
  });

  test("a viewport with no own value writes no block", () => {
    expect(pageCss(styles({ desktop: { opacity: 0.5 } }), NODES)).toBe(`${RULE} { opacity: 0.5; }`);
  });

  test("a whole-value field writes its parts over the inherited parts", () => {
    const css = pageCss(
      styles({ desktop: { transform: { rotate: 10, scale: 2 } }, mobile: { transform: { scale: 1 } } }),
      NODES
    );
    expect(css).toBe(
      `${RULE} { transform: rotate(10deg) scale(2); }\n` +
        `@media (max-width: 767px) {\n${RULE} { transform: rotate(10deg) scale(1); }\n}`
    );
  });

  test("a condition uses the values a viewport inherits", () => {
    const gradient = { from: "#000000", to: "#ffffff" };
    const css = pageCss(styles({ desktop: { backgroundType: "gradient" }, mobile: { backgroundGradient: gradient } }), NODES);
    expect(css).toBe(
      `${RULE} { --np-bg-video: none; }\n` +
      `@media (max-width: 767px) {\n${RULE} { background-image: linear-gradient(180deg, #000000 0%, #ffffff 100%); }\n}`
    );
  });

  test("a condition that hides a field on a narrower viewport resets what the wider rules wrote", () => {
    const gradient = { from: "#000000", to: "#ffffff" };
    const css = pageCss(
      styles({ desktop: { backgroundType: "gradient", backgroundGradient: gradient }, tablet: { backgroundType: "none" } }),
      NODES
    );
    expect(css).toBe(
      `${RULE} { --np-bg-video: none; background-image: linear-gradient(180deg, #000000 0%, #ffffff 100%); }\n` +
        `@media (max-width: 1024px) {\n${RULE} { background-image: initial; --np-bg-video: none; }\n}`
    );
  });

  test("a condition that shows a field from a narrower viewport writes its inherited value", () => {
    const gradient = { from: "#000000", to: "#ffffff" };
    const css = pageCss(
      styles({ desktop: { backgroundType: "none", backgroundGradient: gradient }, tablet: { backgroundType: "gradient" } }),
      NODES
    );
    expect(css).toBe(
      `${RULE} { --np-bg-video: none; }\n` +
        `@media (max-width: 1024px) {\n${RULE} { --np-bg-video: none; background-image: linear-gradient(180deg, #000000 0%, #ffffff 100%); }\n}`
    );
  });

  test("a field that a narrower viewport hides also resets its wider hover rule", () => {
    const map: StyleMap = {
      viewports: {
        desktop: {
          [KEY]: {
            backgroundType: { value: { default: "gradient" } },
            backgroundGradient: { value: { default: { from: "#000000", to: "#ffffff" } }, hoverValue: { default: { to: "#ff0000" } } },
          },
        },
        tablet: { [KEY]: { backgroundType: { value: { default: "none" } } } },
      },
    };
    expect(pageCss(map, NODES)).toContain(
      `@media (max-width: 1024px) {\n${RULE} { background-image: initial; --np-bg-video: none; }\n${RULE}:hover { background-image: initial; }\n}`
    );
  });

  test("a base size on a narrower viewport writes the inherited image again", () => {
    vi.stubEnv("NEXT_PUBLIC_R2_PUBLIC_BASE_URL", "https://media.test");
    const image = {
      filename: "a.jpg",
      mimeType: "image/jpeg",
      size: 1,
      alt: null,
      sizes: { thumb: { key: "a/thumb.webp" }, large: { key: "a/large.webp" } },
    };
    const css = pageCss(
      styles({
        desktop: { backgroundType: "image", backgroundImage: image, backgroundBaseSize: "large" },
        tablet: { backgroundBaseSize: "thumb" },
      }),
      NODES
    );
    vi.unstubAllEnvs();
    expect(css).toBe(
      `${RULE} { --np-bg-video: none; background-image: url("https://media.test/a/large.webp"); }\n` +
        `@media (max-width: 1024px) {\n${RULE} { background-image: url("https://media.test/a/thumb.webp"); }\n}`
    );
  });

  test("a viewport id that is not in the list is ignored", () => {
    expect(pageCss(styles({ watch: { padding: { top: 1 } } }), NODES)).toBe("");
    expect(canvasTexts(styles({ watch: { padding: { top: 1 } } })).join("")).toBe("");
  });

  test("the builder CSS has one text for each viewport, in @container below Desktop", () => {
    expect(canvasTexts(styles({ desktop: { padding: { top: 1 } }, tablet: { padding: { top: 3 } } }))).toEqual([
      scoped(`${RULE} { padding-top: 1px; }`),
      "",
      scoped(`@container (max-width: 1024px) {\n${RULE} { padding-top: 3px; }\n}`),
      "",
    ]);
  });

  test("the builder CSS of a narrower viewport resets and inherits as the page CSS does", () => {
    const map: StyleMap = {
      viewports: {
        desktop: {
          [KEY]: {
            backgroundType: { value: { default: "gradient" } },
            backgroundGradient: { value: { default: { from: "#000000", to: "#ffffff" } } },
            transition: { value: { default: { property: "transform", duration: 300 } } },
          },
        },
        tablet: { [KEY]: { backgroundType: { value: { default: "none" } }, transition: { value: { default: { duration: 0 } } } } },
      },
    };
    expect(canvasTexts(map)[2]).toBe(
      scoped(
        `@container (max-width: 1024px) {\n` +
          `${RULE} { background-image: initial; --np-bg-video: none; transition: transform 0ms ease 0ms; }\n}`
      )
    );
  });

  test("the hover rules come after the normal rules in each block", () => {
    const css = pageCss(
      {
        viewports: {
          desktop: { [KEY]: { opacity: { value: { default: 1 }, hoverValue: { default: 0.5 } } } },
          mobile: { [KEY]: { opacity: { hoverValue: { default: 0.8 } }, padding: { value: { default: { top: 2 } } } } },
        },
      },
      NODES
    );
    expect(css).toBe(
      `${RULE} { opacity: 1; }\n${RULE}:hover { opacity: 0.5; }\n` +
        `@media (max-width: 767px) {\n${RULE} { padding-top: 2px; }\n${RULE}:hover { opacity: 0.8; }\n}`
    );
  });

  test("a hover transform keeps the parts of the normal transform", () => {
    const css = pageCss(
      { viewports: { desktop: { [KEY]: { transform: { value: { default: { rotate: 10 } }, hoverValue: { default: { scale: 2 } } } } } } },
      NODES
    );
    expect(css).toBe(`${RULE} { transform: rotate(10deg); }\n${RULE}:hover { transform: rotate(10deg) scale(2); }`);
  });

  test("the builder CSS also applies a hover rule to the hover preview class", () => {
    const css = builderCss({ viewports: { tablet: { [KEY]: { opacity: { hoverValue: { default: 0.5 } } } } } }, NODES, 2);
    expect(css).toBe(
      scoped(`@container (max-width: 1024px) {\n${RULE}:hover, ${RULE}.np-hover-preview { opacity: 0.5; }\n}`)
    );
  });

  test("the builder CSS reads a viewport unit from the canvas, and the page CSS keeps it", () => {
    const map = styles({ desktop: { height: { size: 100, unit: "vh" } } });

    expect(pageCss(map, NODES)).toBe(`${RULE} { height: 100vh; }`);
    expect(builderCss(map, NODES, 0)).toBe(scoped(`${RULE} { height: 100cqh; }`));
  });

  test("a transition gives one declaration with all four parts", () => {
    const css = pageCss(
      styles({ desktop: { transition: { property: "opacity", duration: 300, timing: "ease-in-out", delay: 50 } } }),
      NODES
    );
    expect(css).toBe(`${RULE} { transition: opacity 300ms ease-in-out 50ms; }`);
  });

  test("a missing transition part is all, ease or 0ms", () => {
    expect(pageCss(styles({ desktop: { transition: { duration: 200 } } }), NODES)).toBe(
      `${RULE} { transition: all 200ms ease 0ms; }`
    );
  });

  test("a narrower viewport writes its transition parts over the inherited ones", () => {
    const css = pageCss(
      styles({ desktop: { transition: { property: "transform", duration: 300 } }, mobile: { transition: { duration: 0 } } }),
      NODES
    );
    expect(css).toBe(
      `${RULE} { transition: transform 300ms ease 0ms; }\n` +
        `@media (max-width: 767px) {\n${RULE} { transition: transform 0ms ease 0ms; }\n}`
    );
  });

  test.each([
    ["property", { property: "width" }],
    ["property", { property: "all; color: red" }],
    ["duration", { duration: -1 }],
    ["duration", { duration: 10001 }],
    ["duration", { duration: "300" }],
    ["timing", { timing: "steps(2)" }],
    ["delay", { delay: 20000 }],
  ])("a transition with an invalid %s writes nothing", (_part, value) => {
    expect(pageCss(styles({ desktop: { transition: { duration: 300, ...value } } }), NODES)).toBe("");
  });

  test("custom CSS comes from the nodes map, after every media query", () => {
    const css = pageCss(
      { ...styles({ mobile: { opacity: 1 } }), nodes: { [KEY]: { customCss: "this { color: red; }" } } },
      NODES
    );
    expect(css).toBe(`@media (max-width: 767px) {\n${RULE} { opacity: 1; }\n}\n${RULE} { color: red; }`);
  });

  test("custom CSS on a viewport is ignored", () => {
    expect(pageCss(styles({ desktop: { customCss: "this { color: red; }" } }), NODES)).toBe("");
  });

  test("Hide on hides the element in the exact range of each chosen viewport", () => {
    const hidden = (hideOn: string[]) => pageCss({ nodes: { [KEY]: { hideOn } } }, NODES);
    expect(hidden(["desktop"])).toBe(`@media (min-width: 1367px) {\n${RULE} { display: none; }\n}`);
    expect(hidden(["notebook"])).toBe(
      `@media (min-width: 1025px) and (max-width: 1366px) {\n${RULE} { display: none; }\n}`
    );
    expect(hidden(["tablet"])).toBe(`@media (min-width: 768px) and (max-width: 1024px) {\n${RULE} { display: none; }\n}`);
    expect(hidden(["mobile"])).toBe(`@media (max-width: 767px) {\n${RULE} { display: none; }\n}`);
  });

  test("an entrance animation writes its timed rule, with defaults for missing parts", () => {
    const css = (node: Record<string, unknown>) => pageCss({ nodes: { [KEY]: node } }, NODES);
    const shared = "animation-name: np-slide-up; animation-timing-function: ease-out; animation-fill-mode: backwards;";
    expect(css({ animationName: "slide-up" })).toBe(
      `${RULE} { ${shared} animation-duration: 600ms; animation-delay: 0ms; }`
    );
    expect(css({ animationName: "slide-up", animationDuration: 1000, animationDelay: 200 })).toContain(
      "animation-duration: 1000ms; animation-delay: 200ms;"
    );
  });

  test("a scroll entrance animation keeps its timing and starts paused", () => {
    const css = pageCss({ nodes: { [KEY]: { animationName: "fade-in", animationPlay: "scroll", animationDelay: 500 } } }, NODES);
    expect(css).toContain("animation-delay: 500ms; animation-play-state: paused; --np-entrance-offset: 15;");
  });

  test("a scroll entrance animation writes its trigger point, and a load one does not", () => {
    const css = (node: Record<string, unknown>) => pageCss({ nodes: { [KEY]: node } }, NODES);
    expect(css({ animationName: "pop", animationPlay: "scroll", animationOffset: 40 })).toContain(
      "--np-entrance-offset: 40;"
    );
    expect(css({ animationName: "pop", animationOffset: 40 })).not.toContain("--np-entrance-offset");
    expect(css({ animationName: "pop", animationPlay: "scroll", animationOffset: 101 })).toBe("");
  });

  test("no entrance animation is written for none, an unknown name or a bad value", () => {
    const css = (node: Record<string, unknown>) => pageCss({ nodes: { [KEY]: node } }, NODES);
    expect(css({ animationName: "none" })).toBe("");
    expect(css({ animationName: "spin" })).toBe("");
    expect(css({ animationName: "pop", animationTimingFunction: "steps(1)" })).toBe("");
    expect(css({ animationName: "pop", animationDelay: -1 })).toBe("");
  });

  test("the entrance rules are by node class, and only for nodes that have one", () => {
    const rules = entranceRuleByClass({ nodes: { [KEY]: { animationName: "pop" } } }, NODES);
    expect([...rules.keys()]).toEqual([RULE.slice(1)]);
    expect(rules.get(RULE.slice(1))).toContain("animation-name: np-pop;");
    expect(entranceRuleByClass({ nodes: { [KEY]: { animationName: "none" } } }, NODES).size).toBe(0);
  });

  test("the builder CSS has the entrance animation", () => {
    const css = builderCustomCss({ nodes: { [KEY]: { animationName: "pop" } } }, NODES);
    expect(css).toContain("animation-name: np-pop;");
  });

  test("Hide on comes after the viewport rules and before the custom CSS", () => {
    const css = pageCss(
      {
        ...styles({ desktop: { opacity: 1 } }),
        nodes: { [KEY]: { hideOn: ["mobile", "watch"], customCss: "this { color: red; }" } },
      },
      NODES
    );
    expect(css).toBe(
      `${RULE} { opacity: 1; }\n@media (max-width: 767px) {\n${RULE} { display: none; }\n}\n${RULE} { color: red; }`
    );
  });

  test("the builder CSS shows a hidden element faded in the exact range of its viewports", () => {
    const texts = canvasTexts({ nodes: { [KEY]: { hideOn: ["desktop", "tablet"] } } });
    const faded = `${RULE} { opacity: 0.4 !important; background-image: repeating-linear-gradient(`;
    expect(texts[0]).toContain(`@container (min-width: 1367px) {\n${faded}`);
    expect(texts[2]).toContain(`@container (min-width: 768px) and (max-width: 1024px) {\n${faded}`);
    expect(texts[1]).toBe("");
    expect(texts[3]).toBe("");
  });

  test("the hidden preview of a viewport comes after its rules", () => {
    const text = canvasTexts({ ...styles({ mobile: { opacity: 1 } }), nodes: { [KEY]: { hideOn: ["mobile"] } } })[3];
    const rules = text.indexOf(`@container (max-width: 767px) {\n${RULE} { opacity: 1; }\n}`);
    const faded = text.indexOf(`@container (max-width: 767px) {\n${RULE} { opacity: 0.4 !important;`);
    expect(rules).toBeGreaterThan(-1);
    expect(faded).toBeGreaterThan(rules);
  });
});

describe("custom CSS in the canvas", () => {
  const KEY = `core:container-${UUID}`;
  const NODES = [{ key: KEY, elementId: "core:container" }];
  const RULE = `.np-${UUID}`;

  const canvas = (customCss: string) => builderCustomCss({ nodes: { [KEY]: { customCss } } }, NODES);
  const scoped = (css: string) => `@scope (.np-canvas) to ([data-builder-ui]) {\n${css}\n}`;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("the custom CSS is inside the scope wrapper", () => {
    expect(canvas("this { color: red; }")).toBe(scoped(`${RULE} { color: red; }`));
  });

  test("no custom CSS gives an empty text", () => {
    expect(builderCustomCss({}, NODES)).toBe("");
  });

  test.each([
    ["(max-width: 767px)", "@container (max-width: 767px)"],
    ["(min-width: 768px) and (max-height: 500px)", "@container (min-width: 768px) and (max-height: 500px)"],
    ["(width >= 48rem)", "@container (width >= 48rem)"],
    ["(400px <= width <= 700px)", "@container (400px <= width <= 700px)"],
    ["(orientation: portrait)", "@container (orientation: portrait)"],
    ["(min-aspect-ratio: 16/9)", "@container (min-aspect-ratio: 16/9)"],
    ["screen and (max-width: 767px)", "@container (max-width: 767px)"],
    ["only screen and (max-width: 767px)", "@container (max-width: 767px)"],
    ["all and (max-width: 767px)", "@container (max-width: 767px)"],
    ["(max-width: 500px), (min-width: 1400px)", "@container (max-width: 500px) or (min-width: 1400px)"],
    ["(prefers-color-scheme: dark)", "@media (prefers-color-scheme: dark)"],
    ["(hover: hover) and (pointer: fine)", "@media (hover: hover) and (pointer: fine)"],
    ["screen", "@media all"],
    ["not print", "@media all"],
  ])("@media %s becomes %s", (query, prelude) => {
    expect(canvas(`@media ${query} { this { color: red; } }`)).toBe(scoped(`${prelude} { ${RULE} { color: red; } }`));
  });

  test("a mixed query becomes a @container inside a @media", () => {
    expect(canvas("@media (hover: hover) and (max-width: 767px) { this { color: red; } } this { margin: 0; }")).toBe(
      scoped(`@media (hover: hover) { @container (max-width: 767px) { ${RULE} { color: red; } }} ${RULE} { margin: 0; }`)
    );
  });

  test.each(["print", "speech", "only print and (max-width: 767px)"])("@media %s removes the block", (query) => {
    expect(canvas(`@media ${query} { this { color: red; } } this { margin: 0; }`)).toBe(
      scoped(`${RULE} { margin: 0; }`)
    );
  });

  test("a print query in a list is dropped from the list", () => {
    expect(canvas("@media print, (max-width: 767px) { this { color: red; } }")).toBe(
      scoped(`@container (max-width: 767px) { ${RULE} { color: red; } }`)
    );
  });

  test("a mixed query list stays @media, with a console warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(canvas("@media (hover: hover), (max-width: 500px) { this { color: red; } }")).toBe(
      scoped(`@media (hover: hover), (max-width: 500px) { ${RULE} { color: red; } }`)
    );
    expect(warn).toHaveBeenCalledOnce();
  });

  test.each([
    ["50vw", "50cqw"],
    ["100vh", "100cqh"],
    ["10vi", "10cqi"],
    ["5vmin", "5cqmin"],
    ["100svh", "100cqh"],
    ["-2.5vw", "-2.5cqw"],
    ["calc(100vw - 2rem)", "calc(100cqw - 2rem)"],
  ])("the unit of %s becomes %s", (value, result) => {
    expect(canvas(`this { width: ${value}; }`)).toBe(scoped(`${RULE} { width: ${result}; }`));
  });

  test("a unit inside a string or a name does not change", () => {
    expect(canvas('this::after { content: "50vw"; --a1vw: 1px; grid-area: x2vw; }')).toBe(
      scoped(`${RULE}::after { content: "50vw"; --a1vw: 1px; grid-area: x2vw; }`)
    );
  });

  test("@keyframes steps do not change, and their units do", () => {
    expect(canvas("@keyframes slide { from { left: 0; } 50% { left: 50vw; } to { left: 100vw; } }")).toBe(
      scoped("@keyframes slide { from { left: 0; } 50% { left: 50cqw; } to { left: 100cqw; } }")
    );
  });

  test("the public page's custom CSS keeps @media and vw", () => {
    const css = pageCss({ nodes: { [KEY]: { customCss: "@media (max-width: 767px) { this { width: 50vw; } }" } } }, NODES);
    expect(css).toBe(`@media (max-width: 767px) { ${RULE} { width: 50vw; } }`);
  });
});

describe("element style settings", () => {
  const KEY = `test:box-${UUID}`;
  const RULE = `.np-${UUID}`;
  const CONTENT: ElementSettingField[] = [{ key: "title", type: "text" }];
  const STYLE: ElementSettingField[] = [
    {
      key: "direction",
      type: "select",
      cssVariable: "--box-direction",
      options: [
        { value: "row", label: "Row" },
        { value: "column", label: "Column" },
      ],
    },
    { key: "columns", type: "number", cssVariable: "--box-columns", min: 1, max: 12, step: 1 },
    { key: "ratio", type: "number", cssVariable: "--box-ratio", min: 0, max: 1, step: 0.1 },
    { key: "gap", type: "length", cssVariable: "--box-gap", min: 0, max: 100, units: ["px", "rem"] },
    { key: "tone", type: "color", cssVariable: "--box-tone", hoverCssVariable: "--box-tone-hover" },
  ];
  const NODES = [{ key: KEY, elementId: "test:box", fields: withHostSettings(CONTENT, styleFields(STYLE)) }];

  // One node with the given entries on each viewport.
  function css(byViewport: Record<string, Record<string, StyleEntry>>): string {
    const viewports = Object.fromEntries(
      Object.entries(byViewport).map(([viewport, entries]) => [viewport, { [KEY]: entries }])
    );
    return pageCss({ viewports }, NODES);
  }

  test("a value is written as the variable on the node class, for each viewport", () => {
    expect(
      css({
        desktop: { direction: { value: { default: "row" } }, gap: { value: { default: { size: 20, unit: "px" } } } },
        mobile: { direction: { value: { default: "column" } } },
      })
    ).toBe(
      `${RULE} { --box-direction: row; --box-gap: 20px; }\n` +
        `@media (max-width: 767px) {\n${RULE} { --box-direction: column; }\n}`
    );
  });

  test("a viewport with no value of its own writes nothing and inherits the wider value", () => {
    expect(css({ desktop: { columns: { value: { default: 3 } } }, tablet: { gap: { value: { default: { size: 1, unit: "rem" } } } } })).toBe(
      `${RULE} { --box-columns: 3; }\n@media (max-width: 1024px) {\n${RULE} { --box-gap: 1rem; }\n}`
    );
  });

  test("the builder CSS writes the variables too", () => {
    expect(builderCss({ viewports: { tablet: { [KEY]: { columns: { value: { default: 2 } } } } } }, NODES, 2)).toBe(
      `@scope (.np-canvas) to ([data-builder-ui]) {\n@container (max-width: 1024px) {\n${RULE} { --box-columns: 2; }\n}\n}`
    );
  });

  test.each([
    ["a select value that is not an option", { direction: { value: { default: "row-reverse" } } }],
    ["a number out of range", { columns: { value: { default: 13 } } }],
    ["a number that is not whole, for a whole number field", { columns: { value: { default: 2.5 } } }],
    ["a number that is not a number", { ratio: { value: { default: "0.5" } } }],
    ["a length with a unit that is not allowed", { gap: { value: { default: { size: 2, unit: "em" } } } }],
    ["a length out of range", { gap: { value: { default: { size: 200, unit: "px" } } } }],
    ["a color that fails the color check", { tone: { value: { default: "red; color: blue" } } }],
    ["a hover color that fails the color check", { tone: { hoverValue: { default: "red; color: blue" } } }],
  ])("%s writes nothing", (_case, entries) => {
    expect(css({ desktop: entries })).toBe("");
  });

  test("a number that is not whole is written when the field allows it", () => {
    expect(css({ desktop: { ratio: { value: { default: 0.5 } } } })).toBe(`${RULE} { --box-ratio: 0.5; }`);
  });

  test("a color is written", () => {
    expect(css({ desktop: { tone: { value: { default: "#ff0000" } } } })).toBe(`${RULE} { --box-tone: #ff0000; }`);
  });

  test("a content field writes nothing", () => {
    expect(css({ desktop: { title: { value: { default: "Hello" } } } })).toBe("");
  });

  test("the hover value goes into the hover variable of the normal rule, with no hover rule", () => {
    expect(
      css({
        desktop: {
          tone: { value: { default: "#000000" }, hoverValue: { default: "#ff0000" } },
          columns: { value: { default: 2 }, hoverValue: { default: 4 } },
        },
      })
    ).toBe(`${RULE} { --box-columns: 2; --box-tone: #000000; --box-tone-hover: #ff0000; }`);
  });

  test("a hover value alone writes the hover variable", () => {
    expect(css({ desktop: { tone: { hoverValue: { default: "#ff0000" } } } })).toBe(`${RULE} { --box-tone-hover: #ff0000; }`);
  });

  test("the hover variable follows the viewports like the normal variable", () => {
    expect(css({ desktop: { tone: { hoverValue: { default: "#ff0000" } } }, mobile: { tone: { hoverValue: { default: "#00ff00" } } } })).toBe(
      `${RULE} { --box-tone-hover: #ff0000; }\n@media (max-width: 767px) {\n${RULE} { --box-tone-hover: #00ff00; }\n}`
    );
  });

  test("the builder CSS writes the hover variable in the normal rule, with no hover preview rule", () => {
    expect(builderCss({ viewports: { desktop: { [KEY]: { tone: { hoverValue: { default: "#ff0000" } } } } } }, NODES, 0)).toBe(
      `@scope (.np-canvas) to ([data-builder-ui]) {\n${RULE} { --box-tone-hover: #ff0000; }\n}`
    );
  });

  test("the field default writes no CSS", () => {
    expect(css({})).toBe("");
  });
});

describe("conditions of element style settings", () => {
  const KEY = `test:box-${UUID}`;
  const RULE = `.np-${UUID}`;
  const CONTENT: ElementSettingField[] = [
    {
      key: "mode",
      type: "select",
      default: "flex",
      options: [
        { value: "flex", label: "Flex" },
        { value: "grid", label: "Grid" },
      ],
    },
  ];
  const STYLE: ElementSettingField[] = [
    {
      key: "tone",
      type: "color",
      cssVariable: "--box-tone",
      hoverCssVariable: "--box-tone-hover",
      condition: { terms: [{ name: "mode", value: "flex" }] },
    },
  ];
  const ENTRIES = { desktop: { [KEY]: { tone: { value: { default: "#000000" }, hoverValue: { default: "#ff0000" } } } } };

  function css(settings?: Record<string, unknown>): string {
    return pageCss({ viewports: ENTRIES }, [
      { key: KEY, elementId: "test:box", settings, fields: withHostSettings(CONTENT, styleFields(STYLE)) },
    ]);
  }

  test("a field that its condition hides writes no variable, normal or hover", () => {
    expect(css({ mode: "grid" })).toBe("");
  });

  test("a field that its condition shows writes its value, also from the defaults", () => {
    const shown = `${RULE} { --box-tone: #000000; --box-tone-hover: #ff0000; }`;
    expect(css({ mode: "flex" })).toBe(shown);
    expect(css()).toBe(shown);
  });

  test("a container in Grid does not write its stored flexbox variables", () => {
    const container = `core:container-${UUID}`;
    expect(
      pageCss({ viewports: { desktop: { [container]: { flexDirection: { value: { default: "column" } }, gridColumns: { value: { default: 3 } } } } } }, [
        {
          key: container,
          elementId: "core:container",
          settings: { layout: "grid" },
          fields: withHostSettings(containerSettings, styleFields(containerStyleSettings)),
        },
      ])
    ).toBe(`${RULE} { --np-container-columns: repeat(3, minmax(0, 1fr)); }`);
  });
});

describe("the container's columns and rows", () => {
  const KEY = `core:container-${UUID}`;
  const RULE = `.np-${UUID}`;
  const NODES = [
    {
      key: KEY,
      elementId: "core:container",
      settings: { layout: "grid" },
      fields: withHostSettings(containerSettings, styleFields(containerStyleSettings)),
    },
  ];

  function css(byViewport: Record<string, Record<string, StyleEntry>>): string {
    const viewports = Object.fromEntries(
      Object.entries(byViewport).map(([viewport, entries]) => [viewport, { [KEY]: entries }])
    );
    return pageCss({ viewports }, NODES);
  }

  test("Columns and Rows write N equal tracks, for each viewport", () => {
    expect(
      css({ desktop: { gridColumns: { value: { default: 3 } }, gridRows: { value: { default: 2 } } }, mobile: { gridColumns: { value: { default: 1 } } } })
    ).toBe(
      `${RULE} { --np-container-columns: repeat(3, minmax(0, 1fr)); --np-container-rows: repeat(2, minmax(0, 1fr)); }\n` +
        `@media (max-width: 767px) {\n${RULE} { --np-container-columns: repeat(1, minmax(0, 1fr)); }\n}`
    );
  });

  test("the limits 1 and 12 are written", () => {
    expect(css({ desktop: { gridColumns: { value: { default: 1 } }, gridRows: { value: { default: 12 } } } })).toBe(
      `${RULE} { --np-container-columns: repeat(1, minmax(0, 1fr)); --np-container-rows: repeat(12, minmax(0, 1fr)); }`
    );
  });

  test.each([0, 13, -1, 2.5, "3", "3, 1fr) red"])("the value %s writes nothing", (value) => {
    expect(css({ desktop: { gridColumns: { value: { default: value } }, gridRows: { value: { default: value } } } })).toBe("");
  });
});
