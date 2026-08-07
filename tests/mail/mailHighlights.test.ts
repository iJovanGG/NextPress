import { expect, test } from "vitest";
import {
  compileHighlightRules,
  highlightRanges,
} from "NextPress/components/input-controls/types";
import { mailFieldHighlights } from "NextPress/mail/mailHighlights";

function colours(text: string, mailFields: string[]) {
  return highlightRanges(text, compileHighlightRules(mailFieldHighlights(mailFields))).map(
    ({ from, to, rule }) => [text.slice(from, to), rule.color, rule.bold]
  );
}

test("declared fields are magenta, any other token red, both bold", () => {
  expect(colours("<p>{{email}} {{password}} {{nmae}}</p>", ["email", "password"])).toEqual([
    ["{{email}}", "#c026d3", true],
    ["{{password}}", "#c026d3", true],
    ["{{nmae}}", "#dc2626", true],
  ]);
});

test("with no fields, every token is red", () => {
  expect(mailFieldHighlights([])).toHaveLength(1);
  expect(colours("{{email}}", [])).toEqual([["{{email}}", "#dc2626", true]]);
});

test("a field name with regex characters matches only itself", () => {
  expect(colours("{{a.b}} {{axb}}", ["a.b"])).toEqual([
    ["{{a.b}}", "#c026d3", true],
    ["{{axb}}", "#dc2626", true],
  ]);
});

test("a field name is not matched as part of a longer token", () => {
  expect(colours("{{emailx}}", ["email"])).toEqual([["{{emailx}}", "#dc2626", true]]);
});
