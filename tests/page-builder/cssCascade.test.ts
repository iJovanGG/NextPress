import { describe, expect, test } from "vitest";
import {
  declarationsOf,
  mediaMatches,
  specificity,
  splitTop,
} from "NextPress/page-builder/assistant/handlers/cssCascade";

describe("splitTop", () => {
  test("splits at commas outside brackets, parentheses and strings", () => {
    expect(splitTop('.a, .b:is(.c, .d), [title="x,y"] , p')).toEqual([
      ".a",
      ".b:is(.c, .d)",
      '[title="x,y"]',
      "p",
    ]);
  });
});

describe("specificity", () => {
  test.each([
    ["*", [0, 0, 0]],
    ["p", [0, 0, 1]],
    [".a", [0, 1, 0]],
    ["#a", [1, 0, 0]],
    ["div.a.b > p", [0, 2, 2]],
    ["a[href]:hover", [0, 2, 1]],
    ["p::before", [0, 0, 2]],
    [":where(.a, #b) p", [0, 0, 1]],
    [":is(.a, #b) p", [1, 0, 1]],
    [".x:not(.a, .b)", [0, 2, 0]],
    [":where(.np-core-container)", [0, 0, 0]],
    ["li:nth-child(2n+1)", [0, 1, 1]],
  ])("%s", (selector, expected) => {
    expect(specificity(selector)).toEqual(expected);
  });
});

describe("declarationsOf", () => {
  test("reads the properties, values and importance, also with ; inside a value", () => {
    expect(declarationsOf('padding: 10px; background: url("a;b.png") !important; --np-gap: 20px')).toEqual([
      { property: "padding", value: "10px", important: false },
      { property: "background", value: 'url("a;b.png")', important: true },
      { property: "--np-gap", value: "20px", important: false },
    ]);
  });
});

describe("mediaMatches", () => {
  const at = (query: string, width: number, height = 800) => mediaMatches(query, width, height);

  test.each([
    ["(max-width: 767px)", 600, true],
    ["(max-width: 767px)", 1000, false],
    ["(min-width: 768px) and (max-width: 1024px)", 900, true],
    ["(min-width: 768px) and (max-width: 1024px)", 1200, false],
    ["screen and (min-width: 48em)", 800, true],
    ["screen and (min-width: 48em)", 700, false],
    ["(width >= 768px)", 800, true],
    ["(width < 768px)", 800, false],
    ["(max-width: 500px), (min-width: 1000px)", 1200, true],
    ["not (max-width: 500px)", 300, false],
    ["print", 1000, false],
    ["all", 1000, true],
    ["(min-height: 700px)", 1000, true],
  ])("%s at %i px", (query, width, expected) => {
    expect(at(query, width)).toBe(expected);
  });
});
