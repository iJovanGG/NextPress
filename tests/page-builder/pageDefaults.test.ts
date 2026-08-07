import { expect, test } from "vitest";
import type { CanvasNode } from "NextPress/documents/tree";
import { REGION_ELEMENT_ID } from "NextPress/documents/regions";
import { chooseDefaultContent } from "NextPress/page-builder/pageDefaults";
import { ids, node } from "../helpers/templateNodes";

const STYLES = { viewports: { desktop: { "a-key": { padding: { value: { default: { top: 4 } } } } } } };
const pageStart = { content: [node("start")], styleSettings: STYLES };
const loginDefault = { content: [node("login")], styleSettings: {} };

function region(name: string, children: CanvasNode[] = []): CanvasNode {
  return { key: `${name}-key`, elementId: REGION_ELEMENT_ID, props: {}, settings: { name }, children };
}

// A layout with two regions, `main` first.
function canvas(main: CanvasNode[], styleSettings = {}) {
  return { tree: [node("core:header"), region("main", main), region("aside"), node("core:footer")], styleSettings };
}

const regionIds = (tree: CanvasNode[] | undefined, index: number) => ids(tree![index].children);

test("a selected type fills an empty page, in the first region", () => {
  const chosen = chooseDefaultContent({ reset: false, specialType: "login" }, canvas([]), { pageStart, specialDefault: loginDefault });

  expect(regionIds(chosen?.tree, 1)).toEqual(["login"]);
  expect(regionIds(chosen?.tree, 2)).toEqual([]);
  expect(ids(chosen!.tree)).toEqual(["core:header", REGION_ELEMENT_ID, REGION_ELEMENT_ID, "core:footer"]);
});

test("a selected type fills a page that still shows its page start", () => {
  const chosen = chooseDefaultContent({ reset: false, specialType: "login" }, canvas([node("start")], STYLES), {
    pageStart,
    specialDefault: loginDefault,
  });

  expect(regionIds(chosen?.tree, 1)).toEqual(["login"]);
  expect(chosen?.styleSettings).toBe(loginDefault.styleSettings);
});

test("a page with its own content keeps it", () => {
  const defaults = { pageStart, specialDefault: loginDefault };

  expect(chooseDefaultContent({ reset: false, specialType: "login" }, canvas([node("own")]), defaults)).toBeUndefined();
});

test("content that is the default of another type is kept", () => {
  const defaults = { pageStart, specialDefault: loginDefault };

  expect(chooseDefaultContent({ reset: false, specialType: "login" }, canvas([node("cart")]), defaults)).toBeUndefined();
});

test("a type with no default, or no type, fills nothing", () => {
  expect(chooseDefaultContent({ reset: false, specialType: "home" }, canvas([]), { pageStart })).toBeUndefined();
  expect(chooseDefaultContent({ reset: false }, canvas([]), { pageStart })).toBeUndefined();
});

test("Reset with a type puts the default of that type, over own content", () => {
  const chosen = chooseDefaultContent({ reset: true, specialType: "login" }, canvas([node("own")]), {
    pageStart,
    specialDefault: loginDefault,
  });

  expect(regionIds(chosen?.tree, 1)).toEqual(["login"]);
});

test("Reset with no type, or a type with no default, puts the page start and its styles", () => {
  const chosen = chooseDefaultContent({ reset: true }, canvas([node("own")]), { pageStart });
  const noDefault = chooseDefaultContent({ reset: true, specialType: "home" }, canvas([node("own")]), { pageStart });

  expect(regionIds(chosen?.tree, 1)).toEqual(["start"]);
  expect(chosen?.styleSettings).toBe(STYLES);
  expect(regionIds(noDefault?.tree, 1)).toEqual(["start"]);
});
