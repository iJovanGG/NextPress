import { expect, test } from "vitest";
import {
  dropEntry,
  hasSameOrder,
  placeInList,
  releaseEntry,
  showPlacements,
  toRuns,
  type Placement,
  type Screen,
} from "../../app/cpanel/(panel)/taxonomies/[name]/[id]/order/pendingMoves";

const entry = (pageTermId: number) => ({
  pageTermId,
  pageId: pageTermId,
  title: `Page ${pageTermId}`,
  pageType: "page",
  status: "published" as const,
  sortOrder: String(pageTermId),
});

const screenOf = (aboveId: number | null, ...ids: number[]): Screen => ({
  aboveId,
  entries: ids.map(entry),
});

const list = (...pageTermIds: number[]) => pageTermIds.map((pageTermId) => ({ pageTermId }));
const ids = (items: { pageTermId: number }[]) => items.map((item) => item.pageTermId);
const show = (screen: Screen, placements: Placement[], ghosts: number[] = []) =>
  showPlacements(screen, placements, new Set(ghosts));

test("a screen without moves shows its own entries, and a ghost is flagged", () => {
  const shown = show(screenOf(null, 1, 2, 3), [], [2]);

  expect(ids(shown)).toEqual([1, 2, 3]);
  expect(shown.map((item) => item.ghost === true)).toEqual([false, true, false]);
});

test("a moved page shows right after its anchor and leaves its old place", () => {
  const placements: Placement[] = [{ entry: entry(3), after: 1 }];

  expect(ids(show(screenOf(null, 1, 2, 3, 4), placements))).toEqual([1, 3, 2, 4]);
});

test("moved pages that follow each other show as a chain after the anchor", () => {
  const placements: Placement[] = [
    { entry: entry(4), after: 1 },
    { entry: entry(3), after: 4 },
  ];

  expect(ids(show(screenOf(null, 1, 2, 3, 4), placements))).toEqual([1, 4, 3, 2]);
});

test("a page moved to the top of the term shows at the top of the first screen only", () => {
  const placements: Placement[] = [{ entry: entry(9), after: null }];

  expect(ids(show(screenOf(null, 1, 2), placements))).toEqual([9, 1, 2]);
  expect(ids(show(screenOf(2, 3, 4), placements))).toEqual([3, 4]);
});

test("a move whose anchor is on another screen is not shown", () => {
  const placements: Placement[] = [{ entry: entry(9), after: 1 }];

  expect(ids(show(screenOf(2, 3, 4), placements))).toEqual([3, 4]);
});

test("a page dropped at the top of a later screen shows there, and not at the end of the screen before", () => {
  const placements: Placement[] = [{ entry: entry(9), after: 2, before: 3 }];

  expect(ids(show(screenOf(2, 3, 4), placements))).toEqual([9, 3, 4]);
  expect(ids(show(screenOf(null, 1, 2), placements))).toEqual([1, 2]);
});

test("a page dropped after an entry gets that entry as its anchor", () => {
  const screen = screenOf(null, 1, 2, 3);
  const shown = show(screen, []);

  const updated = dropEntry(screen, [], shown, entry(3), { pageTermId: 1 }, true);

  expect(updated).toEqual([{ entry: entry(3), after: 1, before: undefined }]);
});

test("a page dropped above the first entry of the first screen goes to the top of the term", () => {
  const screen = screenOf(null, 1, 2, 3);
  const shown = show(screen, []);

  const updated = dropEntry(screen, [], shown, entry(3), { pageTermId: 1 }, false);

  expect(updated?.[0]).toMatchObject({ after: null });
});

test("a page dropped above the first entry of a later screen is anchored by the entry above the screen", () => {
  const screen = screenOf(2, 3, 4, 5);
  const shown = show(screen, []);

  const updated = dropEntry(screen, [], shown, entry(5), { pageTermId: 3 }, false);

  expect(updated?.[0]).toMatchObject({ after: 2, before: 3 });
});

test("a ghost is never an anchor: the entry above it is", () => {
  const screen = screenOf(null, 1, 2, 3, 4);
  const shown = show(screen, [], [2]);

  const updated = dropEntry(screen, [], shown, entry(4), { pageTermId: 3 }, false);

  expect(updated?.[0]).toMatchObject({ after: 1 });
});

test("a page dropped between an anchor and the page already following it takes that page's place", () => {
  const screen = screenOf(null, 1, 2, 3, 4);
  const placements: Placement[] = [{ entry: entry(4), after: 1 }];
  const shown = show(screen, placements);

  const updated = dropEntry(screen, placements, shown, entry(3), { pageTermId: 4 }, false);

  expect(updated).toContainEqual({ entry: entry(4), after: 3, before: undefined });
  expect(updated).toContainEqual({ entry: entry(3), after: 1, before: undefined });
});

test("moving a page that others follow leaves them where they are", () => {
  const screen = screenOf(null, 1, 2, 3, 4);
  const placements: Placement[] = [{ entry: entry(4), after: 2 }];
  const shown = show(screen, placements);

  const updated = dropEntry(screen, placements, shown, entry(2), { pageTermId: 3 }, true);

  expect(updated).toContainEqual({ entry: entry(4), after: 1, before: undefined });
  expect(updated).toContainEqual({ entry: entry(2), after: 3, before: undefined });
});

test("a drop that changes nothing gives no update", () => {
  const screen = screenOf(null, 1, 2, 3);
  const shown = show(screen, []);

  expect(dropEntry(screen, [], shown, entry(2), { pageTermId: 2 }, false)).toBeUndefined();
  expect(dropEntry(screen, [], shown, entry(2), { pageTermId: 3 }, false)).toBeUndefined();
});

test("releasing a moved page removes it and hands its followers to its own anchor", () => {
  const screen = screenOf(null, 1, 2, 3);
  const placements: Placement[] = [
    { entry: entry(3), after: 1 },
    { entry: entry(2), after: 3 },
  ];
  const shown = show(screen, placements);

  expect(releaseEntry(screen, placements, shown, 3)).toEqual([{ entry: entry(2), after: 1, before: undefined }]);
});

test("moved pages form one run under the page that stays, and separate groups form separate runs", () => {
  const placements: Placement[] = [
    { entry: entry(4), after: 1 },
    { entry: entry(5), after: 4 },
    { entry: entry(6), after: 2 },
  ];

  expect(toRuns(placements)).toEqual([
    { anchorPageTermId: 1, pageTermIds: [4, 5] },
    { anchorPageTermId: 2, pageTermIds: [6] },
  ]);
});

test("a run at the top of the term has no anchor, and no moves give no runs", () => {
  expect(toRuns([{ entry: entry(4), after: null }])).toEqual([{ anchorPageTermId: null, pageTermIds: [4] }]);
  expect(toRuns([])).toEqual([]);
});

test("an entry goes before the target entry", () => {
  expect(ids(placeInList(list(1, 2, 3), { pageTermId: 3 }, { pageTermId: 1 }, false))).toEqual([3, 1, 2]);
});

test("an entry goes after the target entry when it comes from above", () => {
  expect(ids(placeInList(list(1, 2, 3), { pageTermId: 1 }, { pageTermId: 3 }, true))).toEqual([2, 3, 1]);
});

test("an entry from outside the list is added, and its ghost in the list is replaced", () => {
  expect(ids(placeInList(list(1, 2, 3), { pageTermId: 3 }, { pageTermId: 2 }, false))).toEqual([1, 3, 2]);
  expect(ids(placeInList(list(1, 2), { pageTermId: 9 }, { pageTermId: 2 }, false))).toEqual([1, 9, 2]);
});

test("an entry dropped after the last entry goes last", () => {
  expect(ids(placeInList(list(1, 2, 3), { pageTermId: 1 }, { pageTermId: 3 }, true))).toEqual([2, 3, 1]);
});

test("dropping an entry on itself changes nothing", () => {
  const items = list(1, 2, 3);
  expect(placeInList(items, { pageTermId: 2 }, { pageTermId: 2 }, false)).toBe(items);
});

test("two lists have the same order when their ids match one by one", () => {
  expect(hasSameOrder(list(1, 2, 3), list(1, 2, 3))).toBe(true);
  expect(hasSameOrder(list(1, 2, 3), list(1, 3, 2))).toBe(false);
  expect(hasSameOrder(list(1, 2), list(1, 2, 3))).toBe(false);
});
