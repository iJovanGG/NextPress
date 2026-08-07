import type { MenuItemInput } from "NextPress/db/queries/menus";
import { customUrlError } from "./customUrl";

// A save posts the editor's tree, and a server action takes any value, so
// the shape is checked here. Labels and URLs come back trimmed.
// `knownFunctionNames` is the registered names plus the ones the menu already
// holds, so an item of an inactive addon survives a save.
export function parseMenuTree(
  value: unknown,
  knownFunctionNames: ReadonlySet<string>
): { tree: MenuItemInput[] } | { error: string } {
  if (!Array.isArray(value)) return { error: "The menu is malformed." };

  const tree: MenuItemInput[] = [];

  for (const item of value) {
    if (typeof item !== "object" || item === null) {
      return { error: "The menu is malformed." };
    }

    const { label, routeId, functionName, customUrl, openInNewTab, children } =
      item as Record<string, unknown>;

    if (typeof label !== "string") return { error: "The menu is malformed." };
    if (routeId !== null && !Number.isInteger(routeId)) {
      return { error: "The menu is malformed." };
    }
    if (functionName !== null && typeof functionName !== "string") {
      return { error: "The menu is malformed." };
    }
    if (customUrl !== null && typeof customUrl !== "string") {
      return { error: "The menu is malformed." };
    }
    if (typeof openInNewTab !== "boolean") return { error: "The menu is malformed." };
    if (label.trim() === "") return { error: "Every menu item needs a label." };

    if (functionName !== null) {
      if (routeId !== null) return { error: "The menu is malformed." };
      if (!knownFunctionNames.has(functionName)) {
        return { error: `Unknown menu item "${functionName}".` };
      }
      if (!Array.isArray(children) || children.length > 0) {
        return { error: "A functional menu item cannot have children." };
      }
    }

    if (customUrl !== null) {
      if (routeId !== null || functionName !== null) {
        return { error: "The menu is malformed." };
      }
      const urlError = customUrlError(customUrl);
      if (urlError) return { error: urlError };
    }

    const parsedChildren = parseMenuTree(children, knownFunctionNames);
    if ("error" in parsedChildren) return parsedChildren;

    tree.push({
      label: label.trim(),
      routeId: routeId as number | null,
      functionName: functionName as string | null,
      customUrl: customUrl === null ? null : (customUrl as string).trim(),
      openInNewTab: customUrl !== null && openInNewTab,
      children: parsedChildren.tree,
    });
  }

  return { tree };
}
