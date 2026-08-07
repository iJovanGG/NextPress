import { treeNodes, type CanvasNode } from "NextPress/documents/tree";
import { BUILDER_UI } from "NextPress/components/input-controls/canvasScope";
import { nodeClass } from "NextPress/page-builder/element-settings/pageCss";
import { layoutOf, ownTexts, spacingOf } from "./measureBox";
import { simplifyHtml } from "./simplifyHtml";
import { fail, nameOf, nodeOf, shortName, unknownAlias, type Outcome, type ToolArgs, type ToolContext } from "./toolContext";

const SEARCHED_ATTRIBUTES = ["alt", "title", "href", "src", "placeholder"];
const MAX_LINES = 20;
const SNIPPET_LENGTH = 60;

export const boxOf = (key: string): Element | null => {
  const cssClass = nodeClass(key);
  return cssClass ? document.querySelector(`.${cssClass}`) : null;
};

// The node classes of the tree, and a test for an element that is the box of a node.
export function nodeBoxes(context: ToolContext) {
  const nodeClasses = new Set(treeNodes(context.builder.tree).map((node) => nodeClass(node.key)));
  const isNodeBox = (element: Element) => Array.from(element.classList).some((name) => nodeClasses.has(name));
  return { nodeClasses, isNodeBox };
}

export async function selectElement(context: ToolContext, args: ToolArgs): Promise<Outcome> {
  const target = nodeOf(context, args.node);
  if (!target) return unknownAlias(args.node);

  context.builder.select(target.key);
  context.expect(() => context.builder.selectedKey === target.key);
  await context.settle();
  boxOf(target.key)?.scrollIntoView?.({ block: "center" });
  return { ok: true, lines: [{ text: `Selected ${shortName(context, target.key)}`, node: target.key }], result: { selected: args.node } };
}

export function inspectElementHtml(context: ToolContext, args: ToolArgs): Outcome {
  const target = nodeOf(context, args.node);
  if (!target) return unknownAlias(args.node);

  const box = boxOf(target.key);
  if (!box) return fail(`${nameOf(context, target.key)} is not on the canvas.`);

  const keysByClass = new Map(treeNodes(context.builder.tree).map((node) => [nodeClass(node.key), node.key]));
  const aliasOfClass = (cssClass: string) => {
    const key = keysByClass.get(cssClass);
    return key ? context.aliases.of(key) : undefined;
  };
  return {
    ok: true,
    lines: [{ text: `Read the HTML of ${shortName(context, target.key)}`, node: target.key }],
    result: simplifyHtml(box, aliasOfClass),
  };
}

// What the canvas applies to the node, with the page CSS and the defaults that the settings do not hold.
export function measureNode(context: ToolContext, args: ToolArgs): Outcome {
  const target = nodeOf(context, args.node);
  if (!target) return unknownAlias(args.node);

  const box = boxOf(target.key);
  if (!box) return fail(`${nameOf(context, target.key)} is not on the canvas.`);

  const { isNodeBox } = nodeBoxes(context);

  const rect = box.getBoundingClientRect();
  const parentKey = context.builder.parentKeyOf(target.key);
  const parentRect = parentKey === null ? undefined : boxOf(parentKey)?.getBoundingClientRect();
  // The children of a node can sit in an inner box, for example the inner box of a boxed container.
  const firstChild = target.node.children[0];
  const holder = (firstChild && boxOf(firstChild.key)?.parentElement) || box;
  const layout = layoutOf(holder);

  return {
    ok: true,
    lines: [],
    result: {
      box: {
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        ...(parentRect && {
          left: Math.round(rect.left - parentRect.left),
          top: Math.round(rect.top - parentRect.top),
        }),
        ...spacingOf(box),
      },
      ...(layout && { layout }),
      texts: ownTexts(box, isNodeBox),
    },
  };
}

// The text and the searched attributes that belong to the box itself: nested
// node boxes and the builder chrome are left out.
function ownValues(box: Element, isNodeBox: (element: Element) => boolean) {
  const text: string[] = [];
  const attributes: string[] = [];
  const visit = (element: Element) => {
    for (const name of SEARCHED_ATTRIBUTES) {
      const value = element.getAttribute(name);
      if (value) attributes.push(value);
    }
    for (const child of Array.from(element.childNodes)) {
      if (child.nodeType === 3) text.push(child.textContent ?? "");
      else if (child.nodeType === 1) {
        const nested = child as Element;
        if (!isNodeBox(nested) && !nested.hasAttribute(BUILDER_UI)) visit(nested);
      }
    }
  };
  visit(box);
  return { text: text.join(" ").replace(/\s+/g, " ").trim(), attributes };
}

// About SNIPPET_LENGTH characters around the match, with "..." where it is cut.
function snippet(value: string, search: string): string {
  const clean = value.replace(/\s+/g, " ").trim();
  const at = clean.toLowerCase().indexOf(search);
  const start = Math.max(0, Math.min(at - Math.floor((SNIPPET_LENGTH - search.length) / 2), clean.length - SNIPPET_LENGTH));
  const end = Math.min(clean.length, start + SNIPPET_LENGTH);
  return `${start > 0 ? "..." : ""}${clean.slice(start, end)}${end < clean.length ? "..." : ""}`;
}

export function findNodesByKeyword(context: ToolContext, args: ToolArgs): Outcome {
  const search = typeof args.search === "string" ? args.search.trim().toLowerCase() : "";
  if (!search) return fail("The search must be a text to look for.");

  const { isNodeBox } = nodeBoxes(context);

  const matches: string[] = [];
  const visit = (nodes: CanvasNode[], path: string[]) => {
    for (const node of nodes) {
      const box = boxOf(node.key);
      if (box) {
        const { text, attributes } = ownValues(box, isNodeBox);
        const found = text.toLowerCase().includes(search)
          ? text
          : attributes.find((value) => value.toLowerCase().includes(search));
        if (found !== undefined) {
          const place = path.length === 0 ? "root" : path.join(" < ");
          matches.push(`${context.aliases.of(node.key)} ${node.elementId} in ${place}: "${snippet(found, search)}"`);
        }
      }
      visit(node.children, [context.aliases.of(node.key), ...path]);
    }
  };
  visit(context.builder.tree, []);

  const lines = matches.slice(0, MAX_LINES);
  if (matches.length > MAX_LINES) lines.push(`${matches.length - MAX_LINES} more matches. Use a more specific search.`);
  return { ok: true, lines: [], result: lines.length > 0 ? lines : ["No node matches."] };
}
