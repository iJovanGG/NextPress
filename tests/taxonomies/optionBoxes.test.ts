import { expect, test } from "vitest";
import { optionBoxes } from "NextPress/taxonomies/optionBoxes";

const field = (key: string, category?: string) => ({ key, category });

test("options of one category share a box, in the order of the first option of each category", () => {
  const boxes = optionBoxes([field("a", "SEO"), field("b", "Look"), field("c", "SEO")]);

  expect(boxes.map((box) => [box.heading, box.fields.map((item) => item.key)])).toEqual([
    ["SEO", ["a", "c"]],
    ["Look", ["b"]],
  ]);
});

test("options with no category go into a General box, before the other boxes", () => {
  const boxes = optionBoxes([field("b", "SEO"), field("a"), field("c")]);

  expect(boxes.map((box) => [box.heading, box.fields.map((item) => item.key)])).toEqual([
    ["General", ["a", "c"]],
    ["SEO", ["b"]],
  ]);
});

test("no options give no boxes", () => {
  expect(optionBoxes([])).toEqual([]);
});
