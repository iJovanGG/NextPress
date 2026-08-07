import type { MoveRun, OrderPageEntry } from "NextPress/db/queries/termPageOrder";

export type DropTarget = { pageTermId: number };

// Puts `entry` before the target entry, or after it when `after` is true.
// An entry already in the list leaves its old place first.
export function placeInList<T extends { pageTermId: number }>(
  items: T[],
  entry: T,
  target: DropTarget,
  after: boolean
): T[] {
  if (target.pageTermId === entry.pageTermId) return items;

  const others = items.filter((item) => item.pageTermId !== entry.pageTermId);
  const overIndex = others.findIndex((item) => item.pageTermId === target.pageTermId);
  if (overIndex === -1) return items;

  const at = after ? overIndex + 1 : overIndex;
  return [...others.slice(0, at), entry, ...others.slice(at)];
}

const idsOf = (items: { pageTermId: number }[]) => items.map((item) => item.pageTermId).join(",");

export function hasSameOrder(first: { pageTermId: number }[], second: { pageTermId: number }[]): boolean {
  return idsOf(first) === idsOf(second);
}

// An unsaved move: a page and the page directly above it in the final list.
export interface Placement {
  entry: OrderPageEntry;
  // Null at the top of the term. The page above can itself be a moved page.
  after: number | null;
  // Set when the page was dropped at the top of a later screen: the first entry
  // of that screen. It keeps the page on that screen, not at the end of the one before.
  before?: number;
}

export interface Screen {
  entries: OrderPageEntry[];
  // The entry above the screen. Null on the first screen.
  aboveId: number | null;
}

export type ShownItem = OrderPageEntry & { ghost?: boolean };

type Anchor = Pick<Placement, "after" | "before">;

// The first entry above `index` that is not a ghost, or the top of the screen.
function anchorAbove(items: ShownItem[], index: number, screen: Screen): Anchor {
  const above = items.slice(0, index).reverse().find((item) => !item.ghost);
  if (above) return { after: above.pageTermId };

  if (screen.aboveId === null) return { after: null };
  return { after: screen.aboveId, before: screen.entries[0]?.pageTermId };
}

// The screen's entries with the unsaved moves applied. A moved page leaves its
// old place and shows after its anchor, or at the top of the screen it was dropped on.
export function showPlacements(
  screen: Screen,
  placements: Placement[],
  ghostIds: ReadonlySet<number>
): ShownItem[] {
  const movedIds = new Set(placements.map((placement) => placement.entry.pageTermId));
  const onScreen = new Set(screen.entries.map((entry) => entry.pageTermId));

  const followers = new Map<number, Placement>();
  for (const placement of placements) {
    if (placement.after !== null && placement.before === undefined) {
      followers.set(placement.after, placement);
    }
  }

  const chainAfter = (id: number): OrderPageEntry[] => {
    const follower = followers.get(id);
    return follower ? [follower.entry, ...chainAfter(follower.entry.pageTermId)] : [];
  };

  const atTop = placements.find((placement) =>
    placement.after === null
      ? screen.aboveId === null
      : placement.before !== undefined && onScreen.has(placement.before)
  );
  const top = atTop ? [atTop.entry, ...chainAfter(atTop.entry.pageTermId)] : [];

  const rest = screen.entries
    .filter((entry) => !movedIds.has(entry.pageTermId))
    .flatMap((entry) => [entry, ...chainAfter(entry.pageTermId)]);

  return [...top, ...rest].map((item) => (ghostIds.has(item.pageTermId) ? { ...item, ghost: true } : item));
}

// The moves without `entryId`. Pages that followed it stay where they are.
export function releaseEntry(
  screen: Screen,
  placements: Placement[],
  shown: ShownItem[],
  entryId: number
): Placement[] {
  const index = shown.findIndex((item) => item.pageTermId === entryId);
  const oldAnchor = index === -1 ? undefined : anchorAbove(shown, index, screen);

  return placements
    .filter((placement) => placement.entry.pageTermId !== entryId)
    .map((placement) =>
      placement.after === entryId && oldAnchor ? { ...placement, ...oldAnchor, before: oldAnchor.before } : placement
    );
}

// The moves after `entry` is dropped on `target`, or undefined when the drop changes nothing.
export function dropEntry(
  screen: Screen,
  placements: Placement[],
  shown: ShownItem[],
  entry: OrderPageEntry,
  target: DropTarget,
  after: boolean
): Placement[] | undefined {
  const placed: ShownItem[] = placeInList(shown, entry, target, after);
  if (hasSameOrder(placed, shown)) return undefined;

  const released = releaseEntry(screen, placements, shown, entry.pageTermId);
  const position = placed.findIndex((item) => item.pageTermId === entry.pageTermId);
  const anchor = anchorAbove(placed, position, screen);

  // A page that followed the same anchor now follows `entry`.
  const below = placed.slice(position + 1).find((item) => !item.ghost);
  const updated = released.map((placement) =>
    placement.entry.pageTermId === below?.pageTermId &&
    placement.after === anchor.after &&
    placement.before === anchor.before
      ? { ...placement, after: entry.pageTermId, before: undefined }
      : placement
  );

  return [...updated, { entry, ...anchor }];
}

// One run for each page that stays above a group of moved pages.
export function toRuns(placements: Placement[]): MoveRun[] {
  const movedIds = new Set(placements.map((placement) => placement.entry.pageTermId));

  const followers = new Map<number, Placement>();
  for (const placement of placements) {
    if (placement.after !== null && movedIds.has(placement.after)) followers.set(placement.after, placement);
  }

  const chainFrom = (placement: Placement): number[] => {
    const follower = followers.get(placement.entry.pageTermId);
    return [placement.entry.pageTermId, ...(follower ? chainFrom(follower) : [])];
  };

  return placements
    .filter((placement) => placement.after === null || !movedIds.has(placement.after))
    .map((root) => ({ anchorPageTermId: root.after, pageTermIds: chainFrom(root) }));
}
