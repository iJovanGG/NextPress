import type { CanvasNode } from "NextPress/documents/tree";
import type { AssistantContext, OutlineNode } from "NextPress/page-builder/assistant/types";
import type { ToolContext } from "./toolContext";

// What the browser tells the model about the page at the start of each round.
export function buildContext(context: ToolContext): AssistantContext {
  const current = context.builder;
  const ids = (value: string | string[]) =>
    [value].flat().map((id) => (id === "*" ? "any element" : id)).join(", ");
  const holdsOf = (node: CanvasNode) => {
    if (current.elements.find((element) => element.id === node.elementId)?.hasChildren === false) {
      return "no children";
    }
    const { accepts, excludes } = current.childRule(node.key);
    const holds = `holds ${ids(accepts)}${excludes ? `, not ${ids(excludes)}` : ""}`;
    return current.hasRoom(node.key) ? holds : `${holds}, full`;
  };
  const outline = (nodes: CanvasNode[]): OutlineNode[] =>
    nodes.map((node) => ({
      alias: context.aliases.of(node.key),
      elementId: node.elementId,
      label: current.labelFor(node.elementId),
      holds: holdsOf(node),
      children: outline(node.children),
    }));
  return {
    outline: outline(current.tree),
    catalog: current.placeableElements.map((element) => ({
      id: element.id,
      label: element.label,
      agentDescription: element.agentDescription,
      hasChildren: element.hasChildren,
      childrenType: element.childrenType,
      childrenExclude: element.childrenExclude,
      maxChildren: element.maxChildren,
    })),
    selected: current.selectedKey ? context.aliases.of(current.selectedKey) : undefined,
    view: { viewport: current.activeViewport, dark: current.darkMode },
  };
}
