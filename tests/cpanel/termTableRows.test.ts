import { expect, test } from "vitest";
import { toTermTableRows } from "../../app/cpanel/(panel)/taxonomies/[name]/termTableRows";

const rows = [
  { id: 1, parentId: null, title: "News", slug: "news", depth: 0 },
  { id: 2, parentId: 1, title: "Local", slug: "local", depth: 1 },
];

test("the tree order indents by depth", () => {
  expect(toTermTableRows(rows, "tree", undefined, null).map((row) => row.indent)).toEqual([0, 1]);
});

test("a sort or a search removes the indents", () => {
  expect(toTermTableRows(rows, "title", undefined, null).map((row) => row.indent)).toEqual([0, 0]);
  expect(toTermTableRows(rows, "tree", "lo", null).map((row) => row.indent)).toEqual([0, 0]);
});

test("a routable taxonomy's rows carry their url", () => {
  expect(toTermTableRows(rows, "tree", undefined, "category")[1].path).toBe("category/local");
  expect(toTermTableRows(rows, "tree", undefined, null)[1].path).toBeNull();
});

test("a row takes the url of its route, which holds its parents", () => {
  const urlPaths = new Map([[2, "category/news/local"]]);

  expect(toTermTableRows(rows, "tree", undefined, "category", urlPaths).map((row) => row.path)).toEqual([
    "category/news",
    "category/news/local",
  ]);
});
