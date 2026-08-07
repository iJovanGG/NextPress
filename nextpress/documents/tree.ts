import type { SettingsValues } from "NextPress/page-builder/element-settings/settingsTypes";
import type { NodeFilter } from "NextPress/filters/filterModule";
import { extractRegions, findRegions, mapRegionContent, regionName, spliceRegions, uniqueRegionName } from "./regions";

// The canvas document. No React here on purpose: these are plain functions over
// plain data, which is what makes them testable in isolation and what
// persistence will serialize.
export interface CanvasNode {
  key: string;
  elementId: string;
  props: Record<string, unknown>;
  settings: SettingsValues;
  children: CanvasNode[];
  filter?: NodeFilter;
}

export function newNode(
  elementId: string,
  children: CanvasNode[] = []
): CanvasNode {
  return {
    key: `${elementId}-${crypto.randomUUID()}`,
    elementId,
    props: {},
    settings: {},
    children,
  };
}

export function cloneNode(node: CanvasNode): CanvasNode {
  return {
    ...node,
    key: `${node.elementId}-${crypto.randomUUID()}`,
    props: { ...node.props },
    settings: { ...node.settings },
    children: node.children.map(cloneNode),
  };
}

// Suffixes regions in a cloned subtree so the copy cannot collide with a name
// already in the document.
function renameClonedRegions(node: CanvasNode, taken: string[]): CanvasNode {
  const used = [...taken];

  const walk = (current: CanvasNode): CanvasNode => {
    const name = regionName(current);
    const children = current.children.map(walk);

    if (name === undefined) return { ...current, children };

    const unique = uniqueRegionName(name, used);
    used.push(unique);
    return { ...current, settings: { ...current.settings, name: unique }, children };
  };

  return walk(node);
}

// Each key of the original subtree, with the key of its copy.
function copiedKeys(original: CanvasNode, copy: CanvasNode, keys = new Map<string, string>()) {
  keys.set(original.key, copy.key);
  original.children.forEach((child, index) => copiedKeys(child, copy.children[index], keys));
  return keys;
}

// Inserts a copy directly after the original. `copies` maps each key of the
// original subtree to the key of its copy.
export function duplicateNode(
  nodes: CanvasNode[],
  key: string
): { nodes: CanvasNode[]; copies: Map<string, string> } {
  const unchanged = { nodes, copies: new Map<string, string>() };
  const entry = indexNodes(nodes).get(key);
  if (!entry) return unchanged;

  const siblings =
    entry.parentKey === null
      ? nodes
      : indexNodes(nodes).get(entry.parentKey)?.node.children ?? [];
  const index = siblings.findIndex((node) => node.key === key);
  if (index === -1) return unchanged;

  const { copy, copies } = copyOf(nodes, entry.node);
  return { nodes: insertNode(nodes, entry.parentKey, index + 1, copy), copies };
}

// A copy of a node that the tree need not hold, such as one from another tab.
// Every key is new, and a region name is unique in the tree.
export function copyOf(
  nodes: CanvasNode[],
  source: CanvasNode
): { copy: CanvasNode; copies: Map<string, string> } {
  const copy = renameClonedRegions(
    cloneNode(source),
    findRegions(nodes).map((region) => region.name)
  );
  return { copy, copies: copiedKeys(source, copy) };
}

// The key of the node and of each node under it, parents first.
export function subtreeKeys(node: CanvasNode): string[] {
  return [node.key, ...node.children.flatMap(subtreeKeys)];
}

// Each node, parents first, in the order of the page.
export function treeNodes(nodes: CanvasNode[]): CanvasNode[] {
  return nodes.flatMap((node) => [node, ...treeNodes(node.children)]);
}

// A null parentKey targets the root list.
export function insertNode(
  nodes: CanvasNode[],
  parentKey: string | null,
  index: number,
  node: CanvasNode
): CanvasNode[] {
  if (parentKey === null) {
    const updatedNodes = [...nodes];
    updatedNodes.splice(index, 0, node);
    return updatedNodes;
  }

  let changed = false;

  const updatedNodes = nodes.map((current) => {
    if (current.key === parentKey) {
      changed = true;
      const children = [...current.children];
      children.splice(index, 0, node);
      return { ...current, children };
    }

    const children = insertNode(current.children, parentKey, index, node);
    if (children === current.children) return current;

    changed = true;
    return { ...current, children };
  });

  return changed ? updatedNodes : nodes;
}

export interface NodeIndexEntry {
  node: CanvasNode;
  parentKey: string | null;
}

export type NodeIndex = Map<string, NodeIndexEntry>;

export function indexNodes(
  nodes: CanvasNode[],
  parentKey: string | null = null,
  index: NodeIndex = new Map()
): NodeIndex {
  for (const node of nodes) {
    index.set(node.key, { node, parentKey });
    indexNodes(node.children, node.key, index);
  }
  return index;
}

export function isDescendant(
  index: NodeIndex,
  ancestorKey: string,
  key: string
) {
  let current = index.get(key)?.parentKey ?? null;
  while (current !== null) {
    if (current === ancestorKey) return true;
    current = index.get(current)?.parentKey ?? null;
  }
  return false;
}

export function removeNode(nodes: CanvasNode[], key: string): CanvasNode[] {
  const index = nodes.findIndex((node) => node.key === key);
  if (index !== -1) {
    const updatedNodes = [...nodes];
    updatedNodes.splice(index, 1);
    return updatedNodes;
  }

  let changed = false;

  const updatedNodes = nodes.map((node) => {
    const children = removeNode(node.children, key);
    if (children === node.children) return node;

    changed = true;
    return { ...node, children };
  });

  return changed ? updatedNodes : nodes;
}

// Removes each node the test matches, with all of its children, at any depth.
// `removed` holds the key of every removed node.
export function removeMatching(
  nodes: CanvasNode[],
  matches: (node: CanvasNode) => boolean
): { nodes: CanvasNode[]; removed: Set<string> } {
  const removed = new Set<string>();

  const keep = (list: CanvasNode[]): CanvasNode[] =>
    list.flatMap((node) => {
      if (matches(node)) {
        subtreeKeys(node).forEach((key) => removed.add(key));
        return [];
      }
      return [{ ...node, children: keep(node.children) }];
    });

  return { nodes: keep(nodes), removed };
}

// Like removeMatching, but only in the content of the regions: the nodes around them stay.
export function removeMatchingInRegions(
  nodes: CanvasNode[],
  matches: (node: CanvasNode) => boolean
): { nodes: CanvasNode[]; removed: Set<string> } {
  const removed = new Set<string>();

  const content = mapRegionContent(extractRegions(nodes), (list) => {
    const purged = removeMatching(list, matches);
    purged.removed.forEach((key) => removed.add(key));
    return purged.nodes;
  });

  return { nodes: spliceRegions(nodes, content), removed };
}

// Mirrors insertNode/removeNode: an untouched branch returns its original array
// so React skips subtrees the edit did not reach.
export function setNodeSetting(
  nodes: CanvasNode[],
  key: string,
  settingKey: string,
  value: unknown
): CanvasNode[] {
  let changed = false;

  const updatedNodes = nodes.map((node) => {
    if (node.key === key) {
      changed = true;
      const settings = { ...node.settings };
      // Clearing a control deletes the key rather than storing undefined, so a
      // persisted document carries only settings that were actually set.
      if (value === undefined) delete settings[settingKey];
      else settings[settingKey] = value;
      return { ...node, settings };
    }

    const children = setNodeSetting(node.children, key, settingKey, value);
    if (children === node.children) return node;

    changed = true;
    return { ...node, children };
  });

  return changed ? updatedNodes : nodes;
}

export function setNodeFilter(
  nodes: CanvasNode[],
  key: string,
  filter: NodeFilter | undefined
): CanvasNode[] {
  let changed = false;

  const updatedNodes = nodes.map((node) => {
    if (node.key === key) {
      changed = true;
      if (filter) return { ...node, filter };
      const rest = { ...node };
      delete rest.filter;
      return rest;
    }

    const children = setNodeFilter(node.children, key, filter);
    if (children === node.children) return node;

    changed = true;
    return { ...node, children };
  });

  return changed ? updatedNodes : nodes;
}

export function moveNode(
  nodes: CanvasNode[],
  key: string,
  parentKey: string | null,
  index: number
): CanvasNode[] {
  const index_ = indexNodes(nodes);
  const entry = index_.get(key);
  if (!entry) return nodes;

  // Refuse to drop a node into itself or its own subtree.
  if (parentKey === key || (parentKey && isDescendant(index_, key, parentKey))) {
    return nodes;
  }

  const siblings =
    entry.parentKey === null
      ? nodes
      : index_.get(entry.parentKey)?.node.children ?? [];
  const from = siblings.findIndex((node) => node.key === key);

  let target = index;
  if (entry.parentKey === parentKey && from !== -1 && from < index) {
    target -= 1;
  }

  const without = removeNode(nodes, key);
  return insertNode(without, parentKey, target, entry.node);
}
