import { describe, expect, test } from "vitest";
import {
  draggedSelection,
  dropSlot,
  flattenItems,
  nestEntries,
  placeBlock,
  removeEntries,
  selectRange,
  withoutBlock,
  withoutBlocks,
  type FlatMenuEntry,
} from "NextPress/menus/menuEditorTree";

// "a", "a/b" style: the depth is the number of slashes.
function list(...paths: string[]): FlatMenuEntry[] {
  return paths.map((path) => ({
    key: path.split("/").at(-1)!,
    depth: path.split("/").length - 1,
  }));
}

function shape(items: FlatMenuEntry[]): string[] {
  return items.map((item) => `${"-".repeat(item.depth)}${item.key}`);
}

describe("withoutBlock", () => {
  test("takes an entry together with its descendants", () => {
    const { block, rest } = withoutBlock(list("a", "a/b", "a/b/c", "d"), "a");

    expect(shape(block)).toEqual(["a", "-b", "--c"]);
    expect(shape(rest)).toEqual(["d"]);
  });
});

describe("withoutBlocks", () => {
  test("takes each selected entry with its descendants, in list order", () => {
    const { block, rest } = withoutBlocks(
      list("a", "a/b", "c", "d", "d/e"),
      new Set(["d", "a"])
    );

    expect(shape(block)).toEqual(["a", "-b", "d", "-e"]);
    expect(shape(rest)).toEqual(["c"]);
  });

  test("a selected entry inside a selected block moves once, with its block", () => {
    const { block, rest } = withoutBlocks(list("a", "a/b", "a/b/c", "d"), new Set(["a", "b"]));

    expect(shape(block)).toEqual(["a", "-b", "--c"]);
    expect(shape(rest)).toEqual(["d"]);
  });

  test("blocks from different depths come out as siblings", () => {
    const { block } = withoutBlocks(list("a", "a/b", "a/b/c", "d"), new Set(["a", "c"]));

    expect(shape(block)).toEqual(["a", "-b", "--c"]);

    const apart = withoutBlocks(list("a", "a/b", "c", "c/d", "c/d/e"), new Set(["b", "e"]));

    expect(shape(apart.block)).toEqual(["b", "e"]);
    expect(shape(apart.rest)).toEqual(["a", "c", "-d"]);
  });

  test("keys that are not in the list change nothing", () => {
    const { block, rest } = withoutBlocks(list("a", "b"), new Set(["zzz"]));

    expect(block).toEqual([]);
    expect(shape(rest)).toEqual(["a", "b"]);
  });
});

describe("selectRange", () => {
  const items = list("a", "a/b", "c", "d", "e");

  test("checks everything from the anchor to the clicked entry when the anchor is checked", () => {
    const result = selectRange(items, new Set(["b", "e"]), "b", "d");

    expect([...result].sort()).toEqual(["b", "c", "d", "e"]);
  });

  test("unchecks the range when the anchor is not checked", () => {
    const result = selectRange(items, new Set(["a", "b", "c", "e"]), "d", "b");

    expect([...result].sort()).toEqual(["a", "e"]);
  });

  test("works whichever of the two comes first", () => {
    const forward = selectRange(items, new Set(["a"]), "a", "c");
    const backward = selectRange(items, new Set(["c"]), "c", "a");

    expect([...forward].sort()).toEqual(["a", "b", "c"]);
    expect([...backward].sort()).toEqual(["a", "b", "c"]);
  });

  test("does not change the set it is given", () => {
    const checked = new Set(["a"]);

    selectRange(items, checked, "a", "c");

    expect([...checked]).toEqual(["a"]);
  });

  test("leaves the selection alone when either key is not in the list", () => {
    const checked = new Set(["a"]);

    expect(selectRange(items, checked, "zzz", "c")).toEqual(checked);
    expect(selectRange(items, checked, "a", "zzz")).toEqual(checked);
  });
});

describe("dropSlot", () => {
  const rest = list("a", "a/b", "c");

  test("drops above or below the entry under the pointer", () => {
    expect(dropSlot(rest, 2, false, 0).index).toBe(2);
    expect(dropSlot(rest, 2, true, 0).index).toBe(3);
  });

  test("never nests deeper than one below the entry above", () => {
    expect(dropSlot(rest, 0, true, 5).depth).toBe(1);
  });

  test("never sits shallower than the entry below", () => {
    // Between a and its child b, a drop can only be a's child.
    expect(dropSlot(rest, 0, true, 0).depth).toBe(1);
  });

  test("the first slot is always top level", () => {
    expect(dropSlot(rest, 0, false, 3).depth).toBe(0);
  });

  test("a null target drops at the end", () => {
    expect(dropSlot(rest, null, false, 1)).toEqual({ index: 3, depth: 1 });
  });

  test("never nests under a leaf", () => {
    const withLeaf = [{ key: "login", depth: 0, leaf: true }, ...list("c")];

    expect(dropSlot(withLeaf, 0, true, 1).depth).toBe(0);
  });
});

describe("placeBlock", () => {
  test("shifts the whole block to the slot's depth", () => {
    const { block, rest } = withoutBlock(list("a", "a/b", "c"), "a");

    const placed = placeBlock(rest, block, { index: 1, depth: 1 });

    expect(shape(placed)).toEqual(["c", "-a", "--b"]);
  });
});

describe("removeEntries", () => {
  test("moves a removed entry's children up one level", () => {
    const removed = removeEntries(list("a", "a/b", "a/b/c", "d"), new Set(["a"]));

    expect(shape(removed)).toEqual(["b", "-c", "d"]);
  });

  test("removes several entries at once", () => {
    const removed = removeEntries(list("a", "a/b", "c"), new Set(["a", "b"]));

    expect(shape(removed)).toEqual(["c"]);
  });
});

describe("nestEntries", () => {
  test("builds the tree the flat list describes", () => {
    interface Node {
      key: string;
      children: Node[];
    }
    const tree = nestEntries(
      list("a", "a/b", "a/b/c", "a/d", "e"),
      (item): Node => ({ key: item.key, children: [] })
    );

    expect(tree).toEqual([
      {
        key: "a",
        children: [
          { key: "b", children: [{ key: "c", children: [] }] },
          { key: "d", children: [] },
        ],
      },
      { key: "e", children: [] },
    ]);
  });
});

describe("flattenItems", () => {
  test("orders depth-first, siblings by position", () => {
    const items = [
      { id: 1, parentId: null, position: 1 },
      { id: 2, parentId: null, position: 0 },
      { id: 3, parentId: 2, position: 0 },
    ];

    expect(flattenItems(items).map(({ item, depth }) => [item.id, depth])).toEqual([
      [2, 0],
      [3, 1],
      [1, 0],
    ]);
  });
});

describe("draggedSelection", () => {
  test("a checked item drags the selection in check order", () => {
    expect(draggedSelection([3, 1, 2], 1)).toEqual([3, 1, 2]);
  });

  test("an unchecked item joins the selection last", () => {
    expect(draggedSelection([3, 1], 7)).toEqual([3, 1, 7]);
  });
});
