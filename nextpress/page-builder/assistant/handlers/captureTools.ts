import { treeNodes } from "NextPress/documents/tree";
import type { Mark } from "../capture";
import { MAX_IMAGES } from "../imageSize";
import { fail, nodeOf, shortName, unknownAlias, type Outcome, type ToolArgs, type ToolContext } from "./toolContext";

// The alias of the page root in the outline.
const ROOT = "root";

// The colors of the outlines, which the message names because the image has no text. Six is about
// the most that a model tells apart.
const MARK_COLORS = [
  { name: "red", css: "#e11d48" },
  { name: "blue", css: "#2563eb" },
  { name: "green", css: "#16a34a" },
  { name: "orange", css: "#ea580c" },
  { name: "purple", css: "#9333ea" },
  { name: "cyan", css: "#0891b2" },
];

const MARKS_ERROR = `marks must be a list of 1 to ${MARK_COLORS.length} aliases of nodes inside the captured nodes.`;

interface Marked {
  marks: Mark[];
  legend: string;
}

// The nodes to outline, each with a color. They must be inside what the capture draws.
function markedNodes(context: ToolContext, value: unknown, inside: Set<string> | "page"): Marked | undefined | { error: string } {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) return { error: MARKS_ERROR };
  if (value.length === 0) return undefined;
  if (value.length > MARK_COLORS.length) return { error: MARKS_ERROR };

  const marks: Mark[] = [];
  const names: string[] = [];
  for (const [index, alias] of value.map(String).entries()) {
    if (alias === ROOT) return { error: 'marks takes the aliases of nodes. For the whole page, use nodes ["root"].' };
    const target = nodeOf(context, alias);
    if (!target) return { error: unknownAlias(alias).error };
    if (inside !== "page" && !inside.has(target.key)) {
      return { error: `${alias} is not inside the captured nodes, so the capture cannot outline it.` };
    }
    marks.push({ key: target.key, color: MARK_COLORS[index].css });
    names.push(`${MARK_COLORS[index].name} = ${alias} ${shortName(context, target.key)}`);
  }
  return { marks, legend: names.join(", ") };
}

export async function captureCanvas(context: ToolContext, args: ToolArgs): Promise<Outcome> {
  if (!Array.isArray(args.nodes) || args.nodes.length === 0 || args.nodes.length > MAX_IMAGES) {
    return fail(
      `nodes must be a list of 1 to ${MAX_IMAGES} aliases of the nodes that you work on, or ["root"] for the whole page.`
    );
  }
  const aliases = args.nodes.map(String);
  const page = aliases.includes(ROOT);
  if (page && aliases.length > 1) return fail('root captures the whole page: give it alone, as ["root"].');

  const keys: string[] = [];
  const drawn = new Set<string>();
  for (const alias of page ? [] : aliases) {
    const target = nodeOf(context, alias);
    if (!target) return unknownAlias(alias);
    keys.push(target.key);
    for (const { key } of treeNodes([target.node])) drawn.add(key);
  }

  const marked = markedNodes(context, args.marks, page ? "page" : drawn);
  if (marked && "error" in marked) return fail(marked.error);

  const captured = await context.capture(page ? undefined : keys, marked?.marks ?? []);
  if ("error" in captured) return fail(captured.error);

  const of = page ? "the page" : aliases.join(", ");
  return {
    ok: true,
    lines: [{ text: `Captured ${of}`, images: captured.images }],
    result: { captured: of, images: captured.images.length, note: "The images follow in the next message." },
    capture: { of, images: captured.images, ...(marked && { outlines: marked.legend }) },
  };
}
