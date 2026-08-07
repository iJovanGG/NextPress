import { validateExpression } from "NextPress/filters/filterModule";
import { nodesOf, type RegionContent } from "NextPress/documents/regions";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export function invalidFilterError(content: RegionContent): string | undefined {
  for (const node of nodesOf(content)) {
    if (!node.filter) continue;
    const validation = validateExpression(node.filter.expression);
    if (!("error" in validation)) continue;
    const element = nextpressRegistries.elements.get(node.elementId);
    return `The filter on ${element?.label ?? element?.name ?? node.elementId} is not valid: ${validation.error}`;
  }
  return undefined;
}
