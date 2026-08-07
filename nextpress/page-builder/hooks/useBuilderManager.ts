"use client";

import { moveDormantContent, type DormantMove } from "NextPress/documents/dormantMove";
import type { DormantContent } from "NextPress/documents/regions";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import type { ElementSettingField, SettingsValues } from "NextPress/page-builder/element-settings/settingsTypes";
import { resolveSettings } from "NextPress/page-builder/element-settings/settings";
import { hostField, hostStyleSettings } from "NextPress/page-builder/element-settings/styleSettings";
import {
  copyStyles,
  nodeStyleSet,
  pasteStyles,
  removeStyles,
  replaceNodeStyles,
  stylesOf,
  setNodeStyle,
  setStylePart,
  styleValues,
  type StyleMap,
  type StyleMode,
  type Slot,
  type StylePart,
} from "NextPress/documents/styleMap";
import { DESKTOP, VIEWPORTS, viewportIndex } from "../viewports";
import { useSiteColorMode } from "./useSiteColorMode";
import type { ContainerStructure, StructureStyles } from "../elements/containerStructures";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import { mergeLayers, resolvedStyles, widerViewport } from "../resolvedStyles";
import {
  builderComponents,
  type BuilderElementComponent,
} from "../registry/builderComponents";
import { acceptsChild } from "../canvas/dragTypes";
import {
  copyOf,
  duplicateNode,
  indexNodes,
  insertNode,
  isDescendant,
  moveNode,
  newNode,
  removeMatching,
  removeMatchingInRegions,
  removeNode,
  setNodeFilter,
  setNodeSetting,
  subtreeKeys,
  treeNodes,
  type CanvasNode,
} from "NextPress/documents/tree";
import {
  readCopiedElement,
  readCopiedStyle,
  writeCopiedElement,
  writeCopiedStyle,
  type CopiedElement,
} from "../builderClipboard";

import { extractRegions, nodesOf } from "NextPress/documents/regions";
import { hasModal, isInTextField } from "./keyEvents";
import type { NodeFilter } from "NextPress/filters/filterModule";

const CONTAINER = coreElementId("container");

const HOST_STYLE_KEYS = hostStyleSettings.map((field) => field.key);

function alertNotCopied(what: "element" | "style", error: unknown) {
  window.alert(`The ${what} was not copied. ${error instanceof Error ? error.message : String(error)}`);
}

function writeStructureStyles(map: StyleMap, nodeKey: string, values: StructureStyles): StyleMap {
  let next = map;
  for (const [viewport, settings] of Object.entries(values)) {
    for (const [settingKey, value] of Object.entries(settings)) {
      next = setStylePart(next, viewport, nodeKey, settingKey, "value", "default", value);
    }
  }
  return next;
}

interface Doc {
  tree: CanvasNode[];
  styles: StyleMap;
  // The stored content of regions that the layout lacks, by region name.
  dormant: DormantContent;
}

// The steps before and after the present document. Each step is an immutable
// document, and a step shares the nodes that the edit left unchanged.
interface History {
  past: Doc[];
  doc: Doc;
  future: Doc[];
  // The last setting edit. A like edit soon after it joins the same step.
  merge?: { key: string; at: number };
}

const MAX_UNDO_STEPS = 100;
const MERGE_GAP_MS = 2000;

const EMPTY_HISTORY: History = { past: [], doc: { tree: [], styles: {}, dormant: {} }, future: [] };

// Edits of one setting on one viewport, part and mode merge.
function mergeKeyOf(key: string, settingKey: string, viewport: string, slot: Slot): string {
  return JSON.stringify([key, settingKey, viewport, slot.part, slot.mode]);
}

function writeSetting(
  current: Doc,
  field: ElementSettingField | undefined,
  key: string,
  settingKey: string,
  viewport: string,
  slot: Slot,
  value: unknown
): Doc {
  if (field?.ignoreViewport) return { ...current, styles: setNodeStyle(current.styles, key, settingKey, value) };
  if (field?.perViewport) {
    return { ...current, styles: setStylePart(current.styles, viewport, key, settingKey, slot.part, slot.mode, value) };
  }
  return { ...current, tree: setNodeSetting(current.tree, key, settingKey, value) };
}

const EDITS: Slot[] = [
  { part: "value", mode: "default" },
  { part: "value", mode: "dark" },
  { part: "hoverValue", mode: "default" },
  { part: "hoverValue", mode: "dark" },
];

export interface ChildRule {
  accepts: string | string[];
  excludes?: string | string[];
}

export interface AddOptions {
  // Whether a new container shows the structure picker. On by default.
  openPicker?: boolean;
}

export type PasteCheck = { copied: false } | { copied: true; error?: string };

export interface SettingEntry {
  settingKey: string;
  slot: Slot;
  value: unknown;
}

export interface BuilderManager {
  tree: CanvasNode[];
  // The Style and Advanced tab values, saved apart from the tree.
  styles: StyleMap;
  // The stored content of regions that the layout lacks, by region name.
  dormant: DormantContent;
  // Every registered element, for the lookup of nodes on the page.
  elements: SerializedPageElement[];
  // The elements that the user's role can place, for the elements panel and the assistant.
  placeableElements: SerializedPageElement[];
  elementById: (id: string) => SerializedPageElement | undefined;
  componentFor: (id: string) => BuilderElementComponent | undefined;
  nodeByKey: (key: string) => CanvasNode | undefined;
  parentKeyOf: (key: string) => string | null;
  labelFor: (id: string) => string;
  accepts: (parentId: string, childId: string) => boolean;
  // What the node takes as children now.
  childRule: (key: string) => ChildRule;
  hasRoom: (parentKey: string | null, movingKey?: string) => boolean;
  // Why an element cannot go under the parent, or nothing when it can. The
  // moving key is a node that is moved, not added.
  placementError: (parentKey: string | null, elementId: string, movingKey?: string) => string | undefined;
  // The nodes whose element is not in the registry, at any depth. With a locked
  // layout only the nodes in the regions count, because the page saves only those.
  missingCount: (layoutLocked: boolean) => number;
  // Removes those nodes with their children and styles, as one undo step.
  purgeMissing: (layoutLocked: boolean) => void;
  // Returns the key of the new node, or nothing when a rule refuses it.
  add: (parentKey: string | null, index: number, elementId: string, options?: AddOptions) => string | undefined;
  // Whether the user's role cannot edit this node's element.
  isBlocked: (key: string) => boolean;
  // False for a blocked or missing node and for a node whose subtree holds one: the copy gets new keys.
  canDuplicate: (key: string) => boolean;
  // Whether the node's element is not in the registry, as when its addon is not active.
  isMissing: (key: string) => boolean;
  // Returns the key of the copy, or nothing when a rule refuses it.
  duplicate: (key: string) => string | undefined;
  // Does nothing when the node cannot be duplicated.
  copy: (key: string) => void;
  // `error` is why the copy cannot go on the target. A null target is the page root.
  pasteCheck: (targetKey: string | null) => PasteCheck;
  // Inside the target when it takes children, otherwise after it. Returns the key of the pasted node.
  paste: (targetKey: string | null) => string | undefined;
  // Keeps the style values of all viewports, hover and dark mode, but not the content or the attributes.
  copyStyle: (key: string) => void;
  canPasteStyle: (targetKey: string) => boolean;
  pasteStyle: (targetKey: string) => boolean;
  // Reports whether the move happened.
  move: (key: string, parentKey: string | null, index: number) => boolean;
  // Reports whether the node existed.
  remove: (key: string) => boolean;
  // The container that was just placed, which shows the structure picker. Never saved.
  placedKey: string | null;
  // Whether an undo or a redo has a step to go to.
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  // The next setting edit starts a new step, as after a save.
  endMerge: () => void;
  // Writes the layout, the child containers and their style values in one update.
  applyStructure: (key: string, structure: ContainerStructure) => void;
  closePicker: () => void;
  setSetting: (key: string, settingKey: string, value: unknown) => void;
  // Undefined removes the node's filter.
  setFilter: (key: string, filter: NodeFilter | undefined) => void;
  // Writes many settings of one node on a viewport in one update: one undo step.
  setSettingsAt: (key: string, viewport: string, entries: SettingEntry[]) => void;
  // What the panel edits: the node's settings and its style values, the hover
  // values in hover mode.
  settingsFor: (key: string) => SettingsValues;
  // The normal style values of a node on a viewport, with what it inherits.
  resolvedStylesFor: (key: string, viewport: string) => SettingsValues;
  // The style values that apply where the active viewport has none: from the
  // wider viewports, and in hover mode also from the normal values.
  inheritedFor: (key: string) => SettingsValues;
  // What the field conditions read: the normal values, also in hover mode.
  conditionValuesFor: (key: string) => SettingsValues;
  // Removes the active viewport's own value, so the field inherits again.
  resetSetting: (key: string, settingKey: string) => void;
  // Whether the Style and Advanced tabs edit the hover values of the selected element.
  hoverMode: boolean;
  setHoverMode: (on: boolean) => void;
  // Whether the canvas shows its dark colors; the Style and Advanced tabs then
  // edit the dark values. Starts off at each page load.
  darkMode: boolean;
  setDarkMode: (on: boolean) => void;
  resolvedSettingsFor: (key: string) => SettingsValues;
  // Moves the content of missing regions to the end of live regions, as one undo step.
  moveDormant: (moves: DormantMove[]) => void;
  // Installs a document and clears the undo history.
  replaceTree: (nodes: CanvasNode[], styles?: StyleMap, dormant?: DormantContent) => void;
  // Installs a document as one undo step, which keeps the history.
  replaceDocument: (nodes: CanvasNode[], styles?: StyleMap) => void;
  // The viewport whose values the Style and Advanced tabs edit and the canvas shows.
  activeViewport: string;
  setActiveViewport: (id: string) => void;
  selectedKey: string | null;
  isSelected: (key: string) => boolean;
  toggleSelected: (key: string) => void;
  // Selects the node, as a click does, even when it is selected already. With a setting key,
  // the settings panel also opens the tab and section of that setting and marks it.
  select: (key: string, settingKey?: string) => void;
  focus?: SettingFocus;
}

// A setting that the settings panel is asked to show. Each request has its own id.
export interface SettingFocus {
  nodeKey: string;
  settingKey: string;
  id: number;
}

function undoKeyAction(event: KeyboardEvent): "undo" | "redo" | undefined {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return undefined;
  const key = event.key.toLowerCase();
  if (key === "z") return event.shiftKey ? "redo" : "undo";
  if (key === "y" && !event.shiftKey) return "redo";
  return undefined;
}

const NO_BLOCKED: readonly string[] = [];

export function useBuilderManager(
  elements: SerializedPageElement[],
  blockedElementIds: readonly string[] = NO_BLOCKED
): BuilderManager {
  // One state, so a change to the tree and its styles is one update.
  const [history, setHistory] = useState<History>(EMPTY_HISTORY);
  const { tree, styles, dormant } = history.doc;
  // Each edit that changes the document is one undo step. An edit with a merge
  // key joins the last step when it has the same key and comes soon after.
  const setDoc = useCallback(
    (change: (current: Doc) => Doc, mergeKey?: string) =>
      setHistory((current) => {
        const doc = change(current.doc);
        if (doc.tree === current.doc.tree && doc.styles === current.doc.styles && doc.dormant === current.doc.dormant) {
          return current;
        }
        const now = Date.now();
        const merge = mergeKey === undefined ? undefined : { key: mergeKey, at: now };
        const joins =
          merge && current.merge?.key === merge.key && now - current.merge.at < MERGE_GAP_MS;
        if (joins) return { ...current, doc, merge };
        return { past: [...current.past, current.doc].slice(-MAX_UNDO_STEPS), doc, future: [], merge };
      }),
    []
  );
  const setTree = useCallback(
    (change: (current: CanvasNode[]) => CanvasNode[]) =>
      setDoc((current) => ({ ...current, tree: change(current.tree) })),
    [setDoc]
  );
  // One key, not a flag per shell -- selecting an element deselects the previous.
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [activeViewport, setActiveViewport] = useState(DESKTOP);
  // Reset by each change of the selection.
  const [hoverMode, setHoverMode] = useState(false);
  const [focus, setFocus] = useState<SettingFocus>();
  const focusCount = useRef(0);
  const [darkMode, setDarkMode] = useState(false);
  useSiteColorMode(setDarkMode);
  const [placedKey, setPlacedKey] = useState<string | null>(null);

  const byId = useMemo(
    () => new Map(elements.map((element) => [element.id, element])),
    [elements]
  );

  const blocked = useMemo(() => new Set(blockedElementIds), [blockedElementIds]);
  const placeableElements = useMemo(
    () => elements.filter((element) => !blocked.has(element.id)),
    [elements, blocked]
  );

  const nodeIndex = useMemo(() => indexNodes(tree), [tree]);

  const isBlocked = useCallback(
    (key: string) => blocked.has(nodeIndex.get(key)?.node.elementId ?? ""),
    [blocked, nodeIndex]
  );

  const isMissing = useCallback(
    (key: string) => {
      const node = nodeIndex.get(key)?.node;
      return node !== undefined && !byId.has(node.elementId);
    },
    [byId, nodeIndex]
  );

  const canDuplicate = useCallback(
    (key: string) => {
      const node = nodeIndex.get(key)?.node;
      return node !== undefined && !subtreeKeys(node).some((inner) => isBlocked(inner) || isMissing(inner));
    },
    [nodeIndex, isBlocked, isMissing]
  );

  const missingCount = useCallback(
    (layoutLocked: boolean) => {
      const saved = layoutLocked ? nodesOf(extractRegions(tree)) : treeNodes(tree);
      return saved.filter((node) => !byId.has(node.elementId)).length;
    },
    [byId, tree]
  );

  const purgeMissing = useCallback(
    (layoutLocked: boolean) => {
      const isMissingNode = (node: CanvasNode) => !byId.has(node.elementId);
      const purge = layoutLocked ? removeMatchingInRegions : removeMatching;

      // The render's tree tells whether the selection goes. The update runs on the newest tree.
      const purgedNow = purge(tree, isMissingNode);
      if (selectedKey && purgedNow.removed.has(selectedKey)) {
        setSelectedKey(null);
        setHoverMode(false);
      }

      setDoc((current) => {
        const purged = purge(current.tree, isMissingNode);
        if (purged.removed.size === 0) return current;
        return { ...current, tree: purged.nodes, styles: removeStyles(current.styles, purged.removed) };
      });
    },
    [byId, selectedKey, setDoc, tree]
  );

  // The style or host field of the node's element with this key. A content
  // field has none: its value goes into the node.
  const fieldOf = useCallback(
    (key: string, settingKey: string) =>
      byId
        .get(nodeIndex.get(key)?.node.elementId ?? "")
        ?.styleSettings.find((field) => field.key === settingKey) ?? hostField(settingKey),
    [byId, nodeIndex]
  );

  // The part and mode of the entry that a style field of the node edits now.
  const editOf = useCallback(
    (key: string, settingKey: string): Slot => {
      const field = fieldOf(key, settingKey);
      return {
        part: hoverMode && field?.hasHover ? "hoverValue" : "value",
        mode: darkMode && field?.supportsDarkmode ? "dark" : "default",
      };
    },
    [hoverMode, darkMode, fieldOf]
  );

  const elementById = useCallback((id: string) => byId.get(id), [byId]);

  const nodeByKey = useCallback(
    (key: string) => nodeIndex.get(key)?.node,
    [nodeIndex]
  );

  const parentKeyOf = useCallback(
    (key: string) => nodeIndex.get(key)?.parentKey ?? null,
    [nodeIndex]
  );

  const componentFor = useCallback((id: string) => builderComponents[id], []);

  const labelFor = useCallback(
    (id: string) => byId.get(id)?.label ?? id,
    [byId]
  );

  const accepts = useCallback(
    (parentId: string, childId: string) =>
      acceptsChild(
        byId.get(parentId)?.childrenType ?? "*",
        childId,
        byId.get(parentId)?.childrenExclude
      ),
    [byId]
  );

  const childRule = useCallback(
    (key: string): ChildRule => {
      const node = nodeIndex.get(key)?.node;
      const definition = node && byId.get(node.elementId);
      return { accepts: definition?.childrenType ?? "*", excludes: definition?.childrenExclude };
    },
    [byId, nodeIndex]
  );

  // The canvas does not render children of an element without hasChildren.
  const isLeaf = useCallback(
    (key: string) => {
      const node = nodeIndex.get(key)?.node;
      return node !== undefined && byId.get(node.elementId)?.hasChildren === false;
    },
    [byId, nodeIndex]
  );

  const takes = useCallback(
    (parentKey: string | null, elementId: string) => {
      if (parentKey === null) return true;
      if (isLeaf(parentKey)) return false;
      const rule = childRule(parentKey);
      return acceptsChild(rule.accepts, elementId, rule.excludes);
    },
    [childRule, isLeaf]
  );

  const hasRoom = useCallback(
    (parentKey: string | null, movingKey?: string) => {
      if (parentKey === null) return true;
      const parent = nodeIndex.get(parentKey)?.node;
      if (!parent) return false;

      const max = byId.get(parent.elementId)?.maxChildren;
      if (max === undefined) return true;

      const arriving =
        movingKey && nodeIndex.get(movingKey)?.parentKey === parentKey ? 0 : 1;
      return parent.children.length + arriving <= max;
    },
    [byId, nodeIndex]
  );

  const placementError = useCallback(
    (parentKey: string | null, elementId: string, movingKey?: string): string | undefined => {
      const label = labelFor(elementId);
      if (!movingKey && (blocked.has(elementId) || blocked.has(byId.get(elementId)?.initialChild ?? ""))) {
        return `Your role cannot add ${label}.`;
      }
      if (parentKey === null) return undefined;
      const parent = nodeIndex.get(parentKey)?.node;
      if (!parent) return "The parent does not exist.";

      const parentLabel = labelFor(parent.elementId);
      if (!byId.has(parent.elementId)) return `${parentLabel} is missing from the registry.`;
      if (movingKey && (parentKey === movingKey || isDescendant(nodeIndex, movingKey, parentKey))) {
        return `${label} cannot move into itself or into one of its own children.`;
      }
      if (isLeaf(parentKey)) return `${parentLabel} takes no children.`;
      if (!hasRoom(parentKey, movingKey)) {
        return `${parentLabel} is full: it takes at most ${byId.get(parent.elementId)?.maxChildren} children.`;
      }
      if (takes(parentKey, elementId)) return undefined;

      const { accepts, excludes } = childRule(parentKey);
      const list = (value: string | string[]) => [value].flat().join(", ");
      return `${parentLabel} does not take ${label} here. It takes: ${list(accepts)}${excludes ? `, except: ${list(excludes)}` : ""}.`;
    },
    [blocked, byId, childRule, hasRoom, isLeaf, labelFor, nodeIndex, takes]
  );

  const add = useCallback(
    (
      parentKey: string | null,
      index: number,
      elementId: string,
      { openPicker = true }: AddOptions = {}
    ): string | undefined => {
      if (placementError(parentKey, elementId)) return undefined;

      const seed = byId.get(elementId)?.initialChild;
      const node = newNode(elementId, seed ? [newNode(seed)] : []);
      const parentId = parentKey === null ? undefined : nodeIndex.get(parentKey)?.node.elementId;
      if (elementId === CONTAINER && parentId === CONTAINER) node.settings = { contentWidth: "full" };

      setTree((current) => insertNode(current, parentKey, index, node));
      if (elementId === CONTAINER) {
        if (openPicker) setPlacedKey(node.key);
      } else if (parentKey !== null) setPlacedKey((current) => (current === parentKey ? null : current));
      return node.key;
    },
    [byId, nodeIndex, placementError, setTree]
  );

  // The copy lands beside the original, so it counts against the parent's cap
  // the same way a new element would. Each copied node gets the styles of its
  // original.
  const duplicate = useCallback(
    (key: string): string | undefined => {
      if (!canDuplicate(key) || !hasRoom(parentKeyOf(key))) return undefined;
      const { nodes, copies } = duplicateNode(tree, key);
      const copyKey = copies.get(key);
      const copy = copyKey ? indexNodes(nodes).get(copyKey)?.node : undefined;
      if (!copy) return undefined;

      // The copy is made from the render's tree so that its key can be returned.
      // The update puts it beside the original in the newest tree.
      setDoc((current) => {
        const entry = indexNodes(current.tree).get(key);
        if (!entry) return current;
        const siblings = entry.parentKey === null
          ? current.tree
          : (indexNodes(current.tree).get(entry.parentKey)?.node.children ?? []);
        const at = siblings.findIndex((node) => node.key === key) + 1;
        return { ...current, tree: insertNode(current.tree, entry.parentKey, at, copy), styles: copyStyles(current.styles, copies) };
      });
      return copyKey;
    },
    [canDuplicate, hasRoom, parentKeyOf, setDoc, tree]
  );

  const copy = useCallback(
    (key: string) => {
      const node = nodeIndex.get(key)?.node;
      if (!node || !canDuplicate(key)) return;
      try {
        writeCopiedElement({ node, styles: stylesOf(styles, new Set(subtreeKeys(node))) });
      } catch (error) {
        alertNotCopied("element", error);
      }
    },
    [canDuplicate, nodeIndex, styles]
  );

  // The stored copy, when this builder has every element in it and the role can add each one.
  const usableCopy = useCallback((): CopiedElement | undefined => {
    const copied = readCopiedElement();
    if (!copied) return undefined;
    const usable = treeNodes([copied.node]).every(({ elementId }) => byId.has(elementId) && !blocked.has(elementId));
    return usable ? copied : undefined;
  }, [blocked, byId]);

  // Inside a target that takes children, at its end. Otherwise after the target.
  const pastePlace = useCallback(
    (targetKey: string | null): { parentKey: string | null; index: number } => {
      if (targetKey === null) return { parentKey: null, index: tree.length };
      if (!isLeaf(targetKey)) {
        return { parentKey: targetKey, index: nodeIndex.get(targetKey)?.node.children.length ?? 0 };
      }
      const parentKey = parentKeyOf(targetKey);
      const siblings = parentKey === null ? tree : (nodeIndex.get(parentKey)?.node.children ?? []);
      return { parentKey, index: siblings.findIndex((node) => node.key === targetKey) + 1 };
    },
    [isLeaf, nodeIndex, parentKeyOf, tree]
  );

  const pasteCheck = useCallback(
    (targetKey: string | null): PasteCheck => {
      const copied = usableCopy();
      if (!copied) return { copied: false };
      return { copied: true, error: placementError(pastePlace(targetKey).parentKey, copied.node.elementId) };
    },
    [pastePlace, placementError, usableCopy]
  );

  const paste = useCallback(
    (targetKey: string | null): string | undefined => {
      const copied = usableCopy();
      if (!copied) return undefined;
      const { parentKey, index } = pastePlace(targetKey);
      if (placementError(parentKey, copied.node.elementId)) return undefined;

      const { copy: pasted, copies } = copyOf(tree, copied.node);
      setDoc((current) => ({
        ...current,
        tree: insertNode(current.tree, parentKey, index, pasted),
        styles: pasteStyles(current.styles, copied.styles, copies),
      }));
      setPlacedKey((current) => (current === parentKey ? null : current));
      setSelectedKey(pasted.key);
      setHoverMode(false);
      return pasted.key;
    },
    [pastePlace, placementError, setDoc, tree, usableCopy]
  );

  const copyStyle = useCallback(
    (key: string) => {
      const node = nodeIndex.get(key)?.node;
      if (!node || !byId.has(node.elementId)) return;
      try {
        writeCopiedStyle({ elementId: node.elementId, ...nodeStyleSet(styles, key) });
      } catch (error) {
        alertNotCopied("style", error);
      }
    },
    [byId, nodeIndex, styles]
  );

  const canPasteStyle = useCallback(
    (targetKey: string) => nodeIndex.has(targetKey) && !isBlocked(targetKey) && readCopiedStyle() !== undefined,
    [isBlocked, nodeIndex]
  );

  // Every host field applies. An own field applies when both elements have it.
  const pasteStyle = useCallback(
    (targetKey: string): boolean => {
      const copied = readCopiedStyle();
      const target = nodeIndex.get(targetKey)?.node;
      if (!copied || !target || isBlocked(targetKey) || isMissing(targetKey)) return false;

      const ownKeys = (elementId: string) => byId.get(elementId)?.styleSettings.map((field) => field.key) ?? [];
      const sourceKeys = new Set(ownKeys(copied.elementId));
      const shared = ownKeys(target.elementId).filter((settingKey) => sourceKeys.has(settingKey));
      const settingKeys = new Set([...HOST_STYLE_KEYS, ...shared]);
      setDoc((current) => ({ ...current, styles: replaceNodeStyles(current.styles, targetKey, settingKeys, copied) }));
      return true;
    },
    [byId, isBlocked, isMissing, nodeIndex, setDoc]
  );

  const move = useCallback(
    (key: string, parentKey: string | null, index: number): boolean => {
      const entry = nodeIndex.get(key);
      if (!entry || placementError(parentKey, entry.node.elementId, key)) return false;

      setTree((current) => moveNode(current, key, parentKey, index));
      if (parentKey !== null) setPlacedKey((current) => (current === parentKey ? null : current));
      return true;
    },
    [nodeIndex, placementError, setTree]
  );

  const remove = useCallback(
    (key: string): boolean => {
      if (!nodeIndex.has(key)) return false;
      setDoc((current) => {
        const node = indexNodes(current.tree).get(key)?.node;
        if (!node) return current;
        return {
          ...current,
          tree: removeNode(current.tree, key),
          styles: removeStyles(current.styles, new Set(subtreeKeys(node))),
        };
      });
      // A removed container takes its whole subtree with it, so a selected
      // descendant must be cleared too, not just the removed node itself.
      if (
        selectedKey &&
        (selectedKey === key || isDescendant(nodeIndex, key, selectedKey))
      ) {
        setSelectedKey(null);
        setHoverMode(false);
      }
      return true;
    },
    [nodeIndex, selectedKey, setDoc]
  );

  const applyStructure = useCallback(
    (key: string, structure: ContainerStructure) => {
      const children = structure.children.map((styles) => {
        const child = newNode(CONTAINER);
        child.settings = { contentWidth: "full" };
        return { child, styles };
      });
      setDoc((current) => {
        let tree = setNodeSetting(current.tree, key, "layout", structure.layout);
        let nextStyles = writeStructureStyles(current.styles, key, structure.styles);
        children.forEach(({ child, styles: childStyles }, index) => {
          tree = insertNode(tree, key, index, child);
          nextStyles = writeStructureStyles(nextStyles, child.key, childStyles);
        });
        return { ...current, tree, styles: nextStyles };
      });
      setPlacedKey(null);
    },
    [setDoc]
  );

  const closePicker = useCallback(() => setPlacedKey(null), []);

  // A style value, also of an element style setting, goes into the style map:
  // for all viewports or for the active one. Any other value goes into the node.
  const setSetting = useCallback(
    (key: string, settingKey: string, value: unknown) => {
      const field = fieldOf(key, settingKey);
      const slot = editOf(key, settingKey);
      setDoc(
        (current) => writeSetting(current, field, key, settingKey, activeViewport, slot, value),
        mergeKeyOf(key, settingKey, !field?.ignoreViewport && field?.perViewport ? activeViewport : "", slot)
      );
    },
    [activeViewport, editOf, fieldOf, setDoc]
  );

  const setFilter = useCallback(
    (key: string, filter: NodeFilter | undefined) => setTree((current) => setNodeFilter(current, key, filter)),
    [setTree]
  );

  const setSettingsAt = useCallback(
    (key: string, viewport: string, entries: SettingEntry[]) =>
      setDoc((current) =>
        entries.reduce(
          (doc, { settingKey, slot, value }) =>
            writeSetting(doc, fieldOf(key, settingKey), key, settingKey, viewport, slot, value),
          current
        )
      ),
    [fieldOf, setDoc]
  );

  // The non-style settings of the node and its values for all viewports.
  const nodeSettingsOf = useCallback(
    (key: string) => {
      const settings = nodeIndex.get(key)?.node.settings ?? {};
      return {
        ...Object.fromEntries(
          Object.entries(settings).filter(([name]) => {
            const field = fieldOf(key, name);
            return !field?.perViewport && !field?.ignoreViewport;
          })
        ),
        ...styles.nodes?.[key],
      };
    },
    [nodeIndex, styles, fieldOf]
  );

  // Each style key of the node from the part and mode that it edits now.
  const byEdit = useCallback(
    (key: string, layer: (edit: Slot) => SettingsValues): SettingsValues =>
      Object.assign(
        {},
        ...EDITS.map((edit) =>
          Object.fromEntries(
            Object.entries(layer(edit)).filter(([name]) => {
              const own = editOf(key, name);
              return own.part === edit.part && own.mode === edit.mode;
            })
          )
        )
      ),
    [editOf]
  );

  // A style key left in the node's settings by an older save is not shown: the
  // CSS no longer reads it.
  const settingsFor = useCallback(
    (key: string) => ({
      ...nodeSettingsOf(key),
      ...byEdit(key, ({ part, mode }) => styleValues(styles, activeViewport, key, part, mode)),
    }),
    [nodeSettingsOf, byEdit, styles, activeViewport]
  );

  const resolvedStylesFor = useCallback(
    (key: string, viewport: string) => resolvedStyles(styles, key, viewport, "value", "default"),
    [styles]
  );

  // What shows where the active viewport has no value of the part being edited.
  // The layers go from the widest viewport down: light, then dark, then hover.
  const inheritedFor = useCallback(
    (key: string) => {
      const wider = widerViewport(activeViewport);
      const resolved = (part: StylePart, mode: StyleMode, id = activeViewport) =>
        resolvedStyles(styles, key, id, part, mode);
      const widerIds = VIEWPORTS.slice(0, viewportIndex(activeViewport)).map((viewport) => viewport.id);
      const at = (part: StylePart, mode: StyleMode, id: string) => styleValues(styles, id, key, part, mode);
      const layers = (part: StylePart, activeDark: boolean) => [
        ...widerIds.flatMap((id) => [at(part, "default", id), at(part, "dark", id)]),
        at(part, "default", activeViewport),
        ...(activeDark ? [at(part, "dark", activeViewport)] : []),
      ];
      return byEdit(key, ({ part, mode }) => {
        if (part === "value" && mode === "default") return wider ? resolved(part, mode, wider.id) : {};
        if (part === "value") return mergeLayers(layers("value", false));
        if (mode === "dark") return mergeLayers([...layers("value", true), ...layers("hoverValue", false)]);
        return mergeLayers([resolved("value", "default"), wider ? resolved(part, mode, wider.id) : {}]);
      });
    },
    [byEdit, styles, activeViewport]
  );

  const conditionValuesFor = useCallback(
    (key: string) => ({
      ...nodeSettingsOf(key),
      ...resolvedStyles(styles, key, activeViewport, "value", "default"),
    }),
    [nodeSettingsOf, styles, activeViewport]
  );

  const resetSetting = useCallback(
    (key: string, settingKey: string) => {
      const { part, mode } = editOf(key, settingKey);
      setDoc((current) => ({
        ...current,
        styles: setStylePart(current.styles, activeViewport, key, settingKey, part, mode, undefined),
      }));
    },
    [activeViewport, editOf, setDoc]
  );

  const resolvedSettingsFor = useCallback(
    (key: string) => {
      const node = nodeIndex.get(key)?.node;
      if (!node) return {};
      return resolveSettings(
        byId.get(node.elementId)?.settings ?? [],
        node.settings
      );
    },
    [byId, nodeIndex]
  );

  // Installs a document loaded from storage. Selection is cleared because the
  // previously selected key may not exist in the incoming tree.
  const replaceTree = useCallback((nodes: CanvasNode[], nextStyles: StyleMap = {}, initialDormant: DormantContent = {}) => {
    setHistory({ past: [], doc: { tree: nodes, styles: nextStyles, dormant: initialDormant }, future: [] });
    setPlacedKey(null);
    setSelectedKey(null);
    setHoverMode(false);
  }, []);

  const moveDormant = useCallback(
    (moves: DormantMove[]) =>
      setDoc((current) => {
        const moved = moveDormantContent(current.tree, current.dormant, moves);
        if (moved.tree === current.tree && moved.dormant === current.dormant) return current;
        return { ...current, ...moved };
      }),
    [setDoc]
  );

  const replaceDocument = useCallback(
    (nodes: CanvasNode[], nextStyles: StyleMap = {}) => {
      setDoc((current) => ({ ...current, tree: nodes, styles: nextStyles }));
      setPlacedKey(null);
      setSelectedKey(null);
      setHoverMode(false);
    },
    [setDoc]
  );

  // The selection stays when its element is in the restored document.
  const goTo = useCallback(
    (target: History) => {
      setHistory(target);
      setPlacedKey(null);
      if (selectedKey && !indexNodes(target.doc.tree).has(selectedKey)) {
        setSelectedKey(null);
        setHoverMode(false);
      }
    },
    [selectedKey]
  );

  const undo = useCallback(() => {
    const { past, doc, future } = history;
    if (past.length === 0) return;
    goTo({ past: past.slice(0, -1), doc: past.at(-1)!, future: [doc, ...future] });
  }, [history, goTo]);

  const endMerge = useCallback(
    () => setHistory((current) => (current.merge ? { ...current, merge: undefined } : current)),
    []
  );

  const redo = useCallback(() => {
    const { past, doc, future } = history;
    if (future.length === 0) return;
    goTo({ past: [...past, doc], doc: future[0], future: future.slice(1) });
  }, [history, goTo]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = undoKeyAction(event);
      if (!action) return;
      if (isInTextField(event) || hasModal()) return;
      event.preventDefault();
      if (action === "undo") undo();
      else redo();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [undo, redo]);

  const isSelected = useCallback(
    (key: string) => selectedKey === key,
    [selectedKey]
  );

  const toggleSelected = useCallback((key: string) => {
    setSelectedKey((current) => (current === key ? null : key));
    setHoverMode(false);
  }, []);

  const select = useCallback((key: string, settingKey?: string) => {
    setSelectedKey(key);
    setHoverMode(false);
    setFocus(settingKey ? { nodeKey: key, settingKey, id: ++focusCount.current } : undefined);
  }, []);

  return {
    tree,
    styles,
    dormant,
    elements,
    placeableElements,
    elementById,
    componentFor,
    nodeByKey,
    parentKeyOf,
    labelFor,
    accepts,
    childRule,
    hasRoom,
    placementError,
    add,
    isBlocked,
    isMissing,
    missingCount,
    purgeMissing,
    canDuplicate,
    duplicate,
    copy,
    pasteCheck,
    paste,
    copyStyle,
    canPasteStyle,
    pasteStyle,
    move,
    remove,
    placedKey,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undo,
    redo,
    endMerge,
    applyStructure,
    closePicker,
    setSetting,
    setFilter,
    setSettingsAt,
    settingsFor,
    resolvedStylesFor,
    inheritedFor,
    conditionValuesFor,
    resetSetting,
    hoverMode,
    setHoverMode,
    darkMode,
    setDarkMode,
    resolvedSettingsFor,
    moveDormant,
    replaceTree,
    replaceDocument,
    activeViewport,
    setActiveViewport,
    selectedKey,
    isSelected,
    toggleSelected,
    select,
    focus,
  };
}
