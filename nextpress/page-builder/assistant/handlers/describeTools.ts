import {
  advancedSections,
  attributeSettings,
  hostStyleSettings,
} from "NextPress/page-builder/element-settings/styleSettings";
import { describeField, notHidden } from "./describeField";
import { previewElement } from "./previewElement";
import { fail, unknownElement, type Outcome, type ToolArgs, type ToolContext } from "./toolContext";

export async function describeElement(context: ToolContext, args: ToolArgs): Promise<Outcome> {
  const element = typeof args.elementId === "string" ? context.builder.elementById(args.elementId) : undefined;
  if (!element) {
    return fail(unknownElement(context, args.elementId));
  }

  const describe = (field: Parameters<typeof describeField>[1]) =>
    describeField(element.id, field, element.sections);
  const [content, style] = await Promise.all([
    Promise.all(notHidden(element.settings).map(describe)),
    Promise.all(notHidden(element.styleSettings).map(describe)),
  ]);
  const preview = previewElement(element, context.builder.componentFor(element.id));
  context.described.add(element.id);
  return {
    ok: true,
    lines: [],
    result: { content, style, box: element.elementType === "structural" ? STRUCTURAL_BOX : WRAPPED_BOX, ...preview },
  };
}

// What `this` in customCss selects. The host puts a div around each element that is not structural.
const WRAPPED_BOX =
  "In customCss, this is a div around the markup of the element. The Advanced settings also apply to this div. To style a tag inside it, use a descendant selector, for example this a { }. Read the markup with inspect_element_html.";
const STRUCTURAL_BOX = "In customCss, this is the tag of the element itself, with no div around it.";

export async function describeAdvanced(_context: ToolContext, args: ToolArgs): Promise<Outcome> {
  const fields = [...hostStyleSettings, ...attributeSettings];
  const groups = Object.keys(advancedSections);
  if (args.group !== undefined && !groups.includes(args.group as string)) {
    return fail(`There is no Advanced group ${JSON.stringify(args.group)}. The groups are: ${groups.join(", ")}.`);
  }

  const result: Record<string, unknown[]> = {};
  for (const group of groups.filter((name) => args.group === undefined || name === args.group)) {
    result[group] = await Promise.all(
      fields
        .filter((field) => field.section === group)
        .map(async (field) => ({
          ...(await describeField(undefined, field)),
          // A host field outside the style map's viewports, such as the CSS ID.
          allViewports: field.perViewport ? undefined : true,
          section: undefined,
        }))
    );
  }
  return { ok: true, lines: [], result };
}
