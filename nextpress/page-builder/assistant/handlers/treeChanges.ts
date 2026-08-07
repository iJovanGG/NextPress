import type { CanvasNode } from "NextPress/documents/tree";
import { alone, type Outcome, type ToolContext } from "./toolContext";

// Each node of a tree with its element id and parent, in tree order, so siblings keep their order.
export type TreeSnapshot = Map<string, { elementId: string; parent: string | null }>;

export function snapshotOf(tree: CanvasNode[]): TreeSnapshot {
  const snapshot: TreeSnapshot = new Map();
  const walk = (nodes: CanvasNode[], parent: string | null) => {
    for (const node of nodes) {
      snapshot.set(node.key, { elementId: node.elementId, parent });
      walk(node.children, node.key);
    }
  };
  walk(tree, null);
  return snapshot;
}

const childrenOf = (snapshot: TreeSnapshot, parent: string | null) =>
  [...snapshot].filter(([, place]) => place.parent === parent).map(([key]) => key);

// The siblings that left their order: all but the longest run that kept it.
function reordered(before: string[], after: string[]): string[] {
  const kept = after.filter((key) => before.includes(key));
  const ranks = kept.map((key) => before.indexOf(key));
  const longest = ranks.map(() => 1);
  const previous = ranks.map(() => -1);
  for (let i = 0; i < ranks.length; i++) {
    for (let j = 0; j < i; j++) {
      if (ranks[j] < ranks[i] && longest[j] + 1 > longest[i]) {
        longest[i] = longest[j] + 1;
        previous[i] = j;
      }
    }
  }
  const stay = new Set<string>();
  for (let i = longest.indexOf(Math.max(0, ...longest)); i >= 0; i = previous[i]) stay.add(kept[i]);
  return kept.filter((key) => !stay.has(key));
}

// The nodes that were added, removed or moved between two trees, each without the nodes inside it.
export function treeChanges(context: ToolContext, before: TreeSnapshot, after: TreeSnapshot): string | undefined {
  const added = [...after.keys()].filter((key) => !before.has(key) && !isNew(after.get(key)!.parent));
  const removed = [...before.keys()].filter((key) => !after.has(key) && !isGone(before.get(key)!.parent));
  function isNew(parent: string | null) {
    return parent !== null && !before.has(parent);
  }
  function isGone(parent: string | null) {
    return parent !== null && !after.has(parent);
  }

  const moved = new Set<string>();
  for (const [key, place] of after) {
    const old = before.get(key);
    if (old && old.parent !== place.parent) moved.add(key);
  }
  for (const parent of new Set([null, ...after.keys()])) {
    const stayed = (snapshot: TreeSnapshot) =>
      childrenOf(snapshot, parent).filter((key) => before.get(key)?.parent === parent && after.get(key)?.parent === parent);
    for (const key of reordered(stayed(before), stayed(after))) moved.add(key);
  }

  const where = (parent: string | null) => (parent === null ? "root" : context.aliases.of(parent));
  const named = (snapshot: TreeSnapshot, key: string) =>
    `${context.aliases.of(key)} ${context.builder.labelFor(snapshot.get(key)!.elementId)}`;
  const parts = [
    added.length > 0 && `Added: ${added.map((key) => `${named(after, key)} (in ${where(after.get(key)!.parent)})`).join(", ")}.`,
    removed.length > 0 && `Removed: ${removed.map((key) => named(before, key)).join(", ")}.`,
    moved.size > 0 && `Moved: ${[...moved].map((key) => `${named(after, key)} (now in ${where(after.get(key)!.parent)})`).join(", ")}.`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : undefined;
}

export function authorChangesTool(context: ToolContext): Outcome {
  const changes = context.authorChanges();
  return alone({
    changes,
    note:
      changes.length > 0
        ? "Each entry is one set of changes, newest last. The aliases name the nodes as they were then."
        : "The author did not change the tree by hand in this chat.",
  });
}
