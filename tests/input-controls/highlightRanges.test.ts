import { afterEach, expect, test, vi } from "vitest";
import {
  compileHighlightRules,
  highlightRanges,
} from "NextPress/components/input-controls/types";

afterEach(() => vi.restoreAllMocks());

const FIELD = { pattern: "\\{\\{email\\}\\}", color: "magenta", bold: true };
const ANY = { pattern: "\\{\\{\\w+\\}\\}", color: "red" };

test("every match of a rule is marked, across lines, in order", () => {
  const ranges = highlightRanges("{{email}}\n<p>{{email}}</p>", compileHighlightRules([FIELD]));

  expect(ranges.map(({ from, to }) => [from, to])).toEqual([
    [0, 9],
    [13, 22],
  ]);
});

test("where two rules match the same text, the earlier rule wins", () => {
  const ranges = highlightRanges("{{email}} {{nmae}}", compileHighlightRules([FIELD, ANY]));

  expect(ranges.map(({ from, rule }) => [from, rule.color])).toEqual([
    [0, "magenta"],
    [10, "red"],
  ]);
});

test("an offset shifts every range", () => {
  const ranges = highlightRanges("{{email}}", compileHighlightRules([FIELD]), 100);

  expect(ranges[0]).toMatchObject({ from: 100, to: 109 });
});

test("an invalid pattern is skipped, the others still apply", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  const rules = compileHighlightRules([{ pattern: "{{(", color: "x" }, FIELD]);

  expect(rules.map(({ rule }) => rule)).toEqual([FIELD]);
  expect(warn).toHaveBeenCalledOnce();
});

test("a pattern that matches empty text is skipped", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});

  expect(compileHighlightRules([{ pattern: "a*", color: "x" }])).toEqual([]);
});

test("a compiled rule gives the same result on every call", () => {
  const rules = compileHighlightRules([FIELD]);

  expect(highlightRanges("{{email}}", rules)).toHaveLength(1);
  expect(highlightRanges("{{email}}", rules)).toHaveLength(1);
});
