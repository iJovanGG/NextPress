// The menu editor holds its tree as a flat list in display order, each entry
// with a depth. A valid list starts at depth 0 and never steps down more than
// one level from the entry above.

export interface FlatMenuEntry {
  key: string;
  depth: number;
  // Takes no children, like a functional item.
  leaf?: boolean;
}

// Where a dragged block lands: an index into the list without that block.
export interface DropSlot {
  index: number;
  depth: number;
}

// Exclusive end of the block at `index`: the entry and its descendants.
export function blockEnd(items: FlatMenuEntry[], index: number): number {
  const depth = items[index].depth;
  let end = index + 1;
  while (end < items.length && items[end].depth > depth) end++;
  return end;
}

export function withoutBlock<T extends FlatMenuEntry>(
  items: T[],
  key: string
): { block: T[]; rest: T[] } {
  const start = items.findIndex((item) => item.key === key);
  if (start === -1) return { block: [], rest: items };

  const end = blockEnd(items, start);
  return {
    block: items.slice(start, end),
    rest: [...items.slice(0, start), ...items.slice(end)],
  };
}

// Each keyed entry with its descendants, in list order. The blocks come out as
// siblings, so the first has depth 0 and none steps down more than one level.
export function withoutBlocks<T extends FlatMenuEntry>(
  items: T[],
  keys: ReadonlySet<string>
): { block: T[]; rest: T[] } {
  const block: T[] = [];
  const rest: T[] = [];

  let index = 0;
  while (index < items.length) {
    if (!keys.has(items[index].key)) {
      rest.push(items[index++]);
      continue;
    }

    const end = blockEnd(items, index);
    const root = items[index].depth;
    for (const item of items.slice(index, end)) {
      block.push({ ...item, depth: item.depth - root });
    }
    index = end;
  }

  return { block, rest };
}

// Every entry from `anchor` to `key`, inclusive, takes the anchor's state:
// checked or not. A key that is not in the list leaves the selection as it is.
export function selectRange(
  items: FlatMenuEntry[],
  checked: ReadonlySet<string>,
  anchor: string,
  key: string
): Set<string> {
  const from = items.findIndex((item) => item.key === anchor);
  const to = items.findIndex((item) => item.key === key);
  const next = new Set(checked);
  if (from === -1 || to === -1) return next;

  const [start, end] = from < to ? [from, to] : [to, from];
  for (const item of items.slice(start, end + 1)) {
    if (checked.has(anchor)) next.add(item.key);
    else next.delete(item.key);
  }
  return next;
}

// `overIndex` null drops at the end. The depth is clamped to what keeps the
// list valid: at most one below the entry above (none below a leaf), at least
// the entry below's.
export function dropSlot(
  rest: FlatMenuEntry[],
  overIndex: number | null,
  below: boolean,
  desiredDepth: number
): DropSlot {
  const index =
    overIndex === null ? rest.length : overIndex + (below ? 1 : 0);
  const previous = rest[index - 1];
  const next = rest[index];
  const max = previous ? previous.depth + (previous.leaf ? 0 : 1) : 0;
  const min = next ? next.depth : 0;

  return { index, depth: Math.min(max, Math.max(min, desiredDepth)) };
}

// Shifts the block so its first entry sits at the slot's depth.
export function placeBlock<T extends FlatMenuEntry>(
  rest: T[],
  block: T[],
  slot: DropSlot
): T[] {
  if (block.length === 0) return rest;

  const shift = slot.depth - block[0].depth;
  const shifted = block.map((item) => ({ ...item, depth: item.depth + shift }));
  return [...rest.slice(0, slot.index), ...shifted, ...rest.slice(slot.index)];
}

// A removed entry's children move up one level, as in WordPress.
export function removeEntries<T extends FlatMenuEntry>(
  items: T[],
  keys: ReadonlySet<string>
): T[] {
  let result = items;

  for (const key of keys) {
    const index = result.findIndex((item) => item.key === key);
    if (index === -1) continue;

    const end = blockEnd(result, index);
    result = [
      ...result.slice(0, index),
      ...result
        .slice(index + 1, end)
        .map((item) => ({ ...item, depth: item.depth - 1 })),
      ...result.slice(end),
    ];
  }

  return result;
}

export function nestEntries<T extends FlatMenuEntry, N extends { children: N[] }>(
  items: T[],
  toNode: (item: T) => N
): N[] {
  const roots: N[] = [];
  // lastAt[d] is the latest node at depth d, the parent of the next at d + 1.
  const lastAt: N[] = [];

  for (const item of items) {
    const node = toNode(item);
    lastAt.length = item.depth;
    (item.depth === 0 ? roots : lastAt[item.depth - 1].children).push(node);
    lastAt.push(node);
  }

  return roots;
}

export interface TreeItem {
  id: number;
  parentId: number | null;
  position: number;
}

// Depth-first, siblings by position: the display order of a stored menu.
export function flattenItems<T extends TreeItem>(
  items: T[]
): { item: T; depth: number }[] {
  const childrenOf = Map.groupBy(items, (item) => item.parentId);

  const result: { item: T; depth: number }[] = [];

  function visit(parentId: number | null, depth: number): void {
    const siblings = [...(childrenOf.get(parentId) ?? [])].sort(
      (a, b) => a.position - b.position
    );
    for (const item of siblings) {
      result.push({ item, depth });
      visit(item.id, depth + 1);
    }
  }

  visit(null, 0);
  return result;
}

// Checked items move in the order they were checked. An unchecked item
// dragged along with them goes last.
export function draggedSelection<K>(checked: K[], dragged: K): K[] {
  return checked.includes(dragged) ? checked : [...checked, dragged];
}
