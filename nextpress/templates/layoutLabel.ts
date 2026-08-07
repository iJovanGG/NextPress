import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// What the author calls a layout: the label of the page type that renders it,
// else the type name. Absent when no layout renders.
export function layoutLabel(templateName: string | undefined): string | undefined {
  if (templateName === undefined) return undefined;
  return nextpressRegistries.pageTypes.get(templateName)?.label ?? templateName;
}
