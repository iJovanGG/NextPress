import { coreElementId } from "NextPress/addon-runtime/elementIds";
import { ROOT } from "NextPress/page-builder/assistant/tools";
import { settingsOfNewNode } from "./settingsTools";
import {
  fail,
  nameOf,
  nodeOf,
  shortName,
  shortTarget,
  targetName,
  type ChatEntry,
  unknownAlias,
  unknownElement,
  type Outcome,
  type ToolArgs,
  type ToolContext,
} from "./toolContext";

const shows = (context: ToolContext, key: string) => () => context.builder.nodeByKey(key) !== undefined;

// The key of the parent: null for the page root, which "root" or null names.
function parentOf(context: ToolContext, value: unknown): { key: string | null } | { error: string } {
  if (value === undefined) return { error: `The parent is required. Use an alias, or "${ROOT}" for the page root.` };
  if (value === null || value === ROOT) return { key: null };
  const parent = nodeOf(context, value);
  return parent ? { key: parent.key } : unknownAlias(value);
}

// The children of a node, or the top level of the page for null.
const childrenOf = (context: ToolContext, parentKey: string | null) =>
  parentKey === null ? context.builder.tree : (context.builder.nodeByKey(parentKey)?.children ?? []);

interface Placement {
  parentKey: string | null;
  position: number;
}

// Where the node goes: after or before a sibling, whose parent is the parent,
// or at the start or the end of a parent that the call names. The model gets
// no numbers to get wrong.
function placementOf(
  context: ToolContext,
  args: { parent?: unknown; position?: unknown; after?: unknown; before?: unknown }
): Placement | { error: string } {
  const current = context.builder;
  if (args.after !== undefined && args.before !== undefined) {
    return { error: 'Use "after" or "before", not both.' };
  }

  const siblingAlias = args.after ?? args.before;
  if (siblingAlias !== undefined) {
    const sibling = nodeOf(context, siblingAlias);
    if (!sibling) return unknownAlias(siblingAlias);
    const parentKey = current.parentKeyOf(sibling.key);

    if (args.parent !== undefined) {
      const named = parentOf(context, args.parent);
      if ("error" in named) return named;
      if (named.key !== parentKey) {
        const correct = parentKey === null ? ROOT : context.aliases.of(parentKey);
        return {
          error: `${nameOf(context, sibling.key)} is in ${targetName(context, parentKey)}. Use parent ${correct}, or leave parent out.`,
        };
      }
    }

    const at = childrenOf(context, parentKey).findIndex((node) => node.key === sibling.key);
    return { parentKey, position: args.after !== undefined ? at + 1 : at };
  }

  const parent = parentOf(context, args.parent);
  if ("error" in parent) return parent;
  if (args.position === undefined || args.position === "end") {
    return { parentKey: parent.key, position: childrenOf(context, parent.key).length };
  }
  if (args.position === "start") return { parentKey: parent.key, position: 0 };
  return { error: `The position must be "start" or "end", not ${JSON.stringify(args.position)}. Leave it out to go to the end.` };
}

interface AddReport {
  lines: ChatEntry[];
  problems: string[];
  warnings: string[];
}

// Adds the node of a spec, then its children one after the other, each at the end.
async function addTree(
  context: ToolContext,
  parentKey: string | null,
  position: number,
  spec: unknown,
  report: AddReport,
  // False for a spec that the code builds, which needs no describe_element call.
  needsDescribe = true
): Promise<string | undefined> {
  const { lines, problems, warnings } = report;
  const { elementId, children, settings } =(spec && typeof spec === "object" ? spec : {}) as Record<string, unknown>;
  if (typeof elementId !== "string") {
    problems.push(`The elementId must be a string from the element catalog. Got: ${Object.keys(spec ?? {}).join(", ") || "nothing"}.`);
    return undefined;
  }
  if (!context.builder.elementById(elementId)) {
    problems.push(unknownElement(context, elementId));
    return undefined;
  }

  const key = context.builder.add(parentKey, position, elementId, { openPicker: false });
  if (!key) {
    problems.push(context.builder.placementError(parentKey, elementId) ?? "The builder refused the new element.");
    return undefined;
  }
  context.expect(shows(context, key));
  // The alias follows the order of creation, parent before children.
  context.aliases.of(key);
  lines.push({ text: `Added ${shortName(context, key, elementId)} to ${shortTarget(context, parentKey)}`, node: key });
  await context.settle();

  const element = context.builder.elementById(elementId);
  if (settings !== undefined && element) {
    if (needsDescribe && !context.described.has(elementId)) {
      problems.push(
        `${nameOf(context, key, elementId)}: The settings are not applied, because you did not describe ${elementId} in this chat. Call describe_element for ${elementId} first, then call set_settings.`
      );
    } else {
      const done = await settingsOfNewNode(context, key, element, settings);
      problems.push(...done.problems);
      warnings.push(...done.warnings);
      await context.settle();
    }
  }

  if (Array.isArray(children)) {
    for (const child of children) {
      await addTree(context, key, childrenOf(context, key).length, child, report, needsDescribe);
    }
  }
  return key;
}

// The nodes under the key, each with its alias and element id, children indented.
function insertedLines(context: ToolContext, key: string, depth = 0): string[] {
  const node = context.builder.nodeByKey(key);
  if (!node) return [];
  return [
    `${"  ".repeat(depth)}${context.aliases.of(key)} ${node.elementId}`,
    ...node.children.flatMap((child) => insertedLines(context, child.key, depth + 1)),
  ];
}

function addedIds(context: ToolContext, key: string): string[] {
  const node = context.builder.nodeByKey(key);
  if (!node) return [];
  return [node.elementId, ...node.children.flatMap((child) => addedIds(context, child.key))];
}

export async function addElement(context: ToolContext, args: ToolArgs): Promise<Outcome> {
  const place = placementOf(context, args);
  if ("error" in place) return fail(place.error);

  const report: AddReport = { lines: [], problems: [], warnings: [] };
  const key = await addTree(context, place.parentKey, place.position, args, report);
  if (!key) return fail(report.problems.join(" "));
  const { lines, problems, warnings } = report;
  const inserted = insertedLines(context, key);
  return {
    ok: true,
    node: context.aliases.of(key),
    lines,
    problems: problems.length > 0 ? problems : undefined,
    warnings: warnings.length > 0 ? warnings : undefined,
    // A single node has only its alias, which the result already gives.
    inserted: inserted.length > 1 ? inserted : undefined,
    added: addedIds(context, key),
  };
}

const CONTAINER = coreElementId("container");
const MAX_COLUMNS = 12;

// A row of columns, each a container with a width in percent. When the widths add up to more
// than 100, the extra columns go into a new line. Each column is as wide as the row on mobile.
export async function addColumns(context: ToolContext, args: ToolArgs): Promise<Outcome> {
  const widths = args.widths;
  if (
    !Array.isArray(widths) ||
    widths.length === 0 ||
    widths.length > MAX_COLUMNS ||
    !widths.every((width) => typeof width === "number" && width > 0 && width <= 100)
  ) {
    return fail(`widths must be a list of 1 to ${MAX_COLUMNS} numbers, each over 0 and at most 100, in percent.`);
  }
  const place = placementOf(context, args);
  if ("error" in place) return fail(place.error);

  const report: AddReport = { lines: [], problems: [], warnings: [] };
  // Columns that fit shrink for the gap, as in the structure picker. Only columns that do not fit
  // wrap, and then the gap would count with the widths, so it goes. The columns have padding.
  const wraps = widths.reduce((sum, width) => sum + width, 0) > 100;
  const spec = {
    elementId: CONTAINER,
    settings: { flexDirection: "row", ...(wraps && { flexWrap: "wrap", columnGap: { size: 0, unit: "px" } }) },
    children: widths.map((size) => ({ elementId: CONTAINER, settings: { width: { size, unit: "%" } } })),
  };
  const key = await addTree(context, place.parentKey, place.position, spec, report, false);
  if (!key) return fail(report.problems.join(" "));

  const container = context.builder.elementById(CONTAINER);
  for (const column of context.builder.nodeByKey(key)?.children ?? []) {
    if (!container) break;
    const done = await settingsOfNewNode(context, column.key, container, { width: { size: 100, unit: "%" } }, "mobile");
    report.problems.push(...done.problems);
    await context.settle();
  }

  const { problems, warnings } = report;
  return {
    ok: true,
    node: context.aliases.of(key),
    lines: [{ text: `Added ${widths.length} columns to ${shortTarget(context, place.parentKey)}`, node: key }],
    problems: problems.length > 0 ? problems : undefined,
    warnings: warnings.length > 0 ? warnings : undefined,
    inserted: insertedLines(context, key),
    added: addedIds(context, key),
  };
}

export function moveElement(context: ToolContext, args: ToolArgs): Outcome {
  const current = context.builder;
  const moving = nodeOf(context, args.node);
  if (!moving) return unknownAlias(args.node);
  const place = placementOf(context, args);
  if ("error" in place) return fail(place.error);

  const label = shortName(context, moving.key);
  if (!current.move(moving.key, place.parentKey, place.position)) {
    return fail(current.placementError(place.parentKey, moving.node.elementId, moving.key) ?? "The builder refused the move.");
  }
  context.expect(() => context.builder.parentKeyOf(moving.key) === place.parentKey);
  return { ok: true, lines: [{ text: `Moved ${label} to ${shortTarget(context, place.parentKey)}`, node: moving.key }] };
}

export function removeElement(context: ToolContext, args: ToolArgs): Outcome {
  const target = nodeOf(context, args.node);
  if (!target) return unknownAlias(args.node);

  const label = shortName(context, target.key);
  if (!context.builder.remove(target.key)) return unknownAlias(args.node);
  context.expect(() => context.builder.nodeByKey(target.key) === undefined);
  return { ok: true, lines: [{ text: `Removed ${label}` }] };
}

export function duplicateElement(context: ToolContext, args: ToolArgs): Outcome {
  const current = context.builder;
  const target = nodeOf(context, args.node);
  if (!target) return unknownAlias(args.node);

  const label = nameOf(context, target.key);
  if (!current.canDuplicate(target.key)) return fail(`${label} cannot be duplicated: it is, or holds, an element that the author's role cannot edit.`);
  const shortLabel = shortName(context, target.key);
  const copy = current.duplicate(target.key);
  if (!copy) {
    const reason = current.placementError(current.parentKeyOf(target.key), target.node.elementId);
    return fail(reason ?? `${label} could not be duplicated.`);
  }
  context.expect(shows(context, copy));
  return { ok: true, node: context.aliases.of(copy), lines: [{ text: `Duplicated ${shortLabel}`, node: copy }] };
}
