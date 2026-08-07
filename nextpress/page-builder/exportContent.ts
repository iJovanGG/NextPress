import { nodesOf, type RegionContent } from "NextPress/documents/regions";
import { stylesOf, type StyleMap } from "NextPress/documents/styleMap";

// The content with the style entries of its own nodes only, as one JSON text.
export function exportContent(content: RegionContent, styles: StyleMap): string {
  const nodeKeys = new Set(nodesOf(content).map((node) => node.key));
  return JSON.stringify({ content, styles: stylesOf(styles, nodeKeys) }, null, 2);
}
