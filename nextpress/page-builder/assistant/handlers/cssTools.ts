import { BUILDER_UI } from "NextPress/components/input-controls/canvasScope";
import { boxOf, nodeBoxes } from "./canvasTools";
import {
  compareSpecificity,
  declarationsOf,
  mediaMatches,
  specificity,
  splitTop,
  type Declaration,
  type Specificity,
} from "./cssCascade";
import { fail, nameOf, nodeOf, unknownAlias, type Outcome, type ToolArgs, type ToolContext } from "./toolContext";

const MAX_ELEMENTS = 12;
const MAX_DECLARATIONS = 60;

const NOTE =
  "These are the rules of the stylesheet files that win for each element, as the author wrote them. The settings and the customCss of the nodes are not listed: read them with get_settings. Rules that depend on :root, html, a hover state or @layer are not matched.";

interface FileRule {
  selectors: string[];
  declarations: Declaration[];
  source: string;
  // The media queries around the rule, outermost first.
  media: string[];
  order: number;
}

// The style rules of a list, with the media queries around them. A block that is not a media
// rule, such as @supports, counts as on.
function collect(rules: CSSRuleList, source: string, media: string[], out: FileRule[]): void {
  for (const rule of Array.from(rules)) {
    const styled = rule as CSSStyleRule;
    const blocked = rule as CSSMediaRule;
    if (typeof styled.selectorText === "string") {
      out.push({
        selectors: splitTop(styled.selectorText),
        declarations: declarationsOf(styled.style.cssText),
        source,
        media,
        order: out.length,
      });
    } else if (blocked.cssRules) {
      const query = blocked.media?.mediaText;
      collect(blocked.cssRules, source, query ? [...media, query] : media, out);
    }
  }
}

// The rules of the sheets that the canvas has now. A hidden style tag lets the browser parse the text.
function fileRules(sheets: { name: string; css: string }[]): FileRule[] {
  const loaded = new Set(Array.from(document.querySelectorAll("link[data-name]")).map((link) => link.getAttribute("data-name")));
  const out: FileRule[] = [];
  for (const { name, css } of sheets) {
    if (!loaded.has(name)) continue;
    const style = document.createElement("style");
    style.media = "not all";
    style.textContent = css;
    document.head.append(style);
    try {
      if (style.sheet) collect(style.sheet.cssRules, name, [], out);
    } finally {
      style.remove();
    }
  }
  return out;
}

// The element itself and the elements inside it that are not other nodes or builder controls.
function partsOf(box: Element, isNodeBox: (element: Element) => boolean): Element[] {
  const parts: Element[] = [];
  const visit = (element: Element) => {
    if (parts.length >= MAX_ELEMENTS) return;
    parts.push(element);
    for (const child of Array.from(element.children)) {
      if (!isNodeBox(child) && !child.hasAttribute(BUILDER_UI)) visit(child);
    }
  };
  visit(box);
  return parts;
}

// The tag and the first classes of the element, without the class of its node.
function labelOf(element: Element, nodeClasses: Set<string | undefined>): string {
  const classes = Array.from(element.classList).filter((name) => !nodeClasses.has(name));
  return `${element.tagName.toLowerCase()}${classes.slice(0, 3).map((name) => `.${name}`).join("")}`;
}

interface Candidate {
  rule: FileRule;
  declaration: Declaration;
  specificity: Specificity;
}

const wins = (a: Candidate, b: Candidate) =>
  a.declaration.important !== b.declaration.important
    ? a.declaration.important
    : compareSpecificity(a.specificity, b.specificity) !== 0
      ? compareSpecificity(a.specificity, b.specificity) > 0
      : a.rule.order > b.rule.order;

// The rules that win a property for the element, each with only its winning declarations.
function winners(element: Element, rules: FileRule[]) {
  const best = new Map<string, Candidate>();
  const matched = new Map<FileRule, { selector: string; specificity: Specificity }>();
  for (const rule of rules) {
    let hit: { selector: string; specificity: Specificity } | undefined;
    for (const selector of rule.selectors) {
      try {
        if (!element.matches(selector)) continue;
      } catch {
        continue;
      }
      const found = { selector, specificity: specificity(selector) };
      if (!hit || compareSpecificity(found.specificity, hit.specificity) > 0) hit = found;
    }
    if (!hit) continue;
    matched.set(rule, hit);
    for (const declaration of rule.declarations) {
      const candidate = { rule, declaration, specificity: hit.specificity };
      const current = best.get(declaration.property);
      if (!current || wins(candidate, current)) best.set(declaration.property, candidate);
    }
  }

  const kept = new Map<FileRule, Record<string, string>>();
  for (const [property, { rule, declaration }] of best) {
    kept.set(rule, { ...kept.get(rule), [property]: declaration.important ? `${declaration.value} !important` : declaration.value });
  }
  return [...kept]
    .sort(([a], [b]) => a.order - b.order)
    .map(([rule, declarations]) => ({
      selector: matched.get(rule)!.selector,
      specificity: matched.get(rule)!.specificity.join(","),
      source: rule.source,
      ...(rule.media.length > 0 && { media: rule.media.join(" and ") }),
      declarations,
    }));
}

export async function appliedCss(context: ToolContext, args: ToolArgs): Promise<Outcome> {
  const target = nodeOf(context, args.node);
  if (!target) return unknownAlias(args.node);

  const box = boxOf(target.key);
  if (!box) return fail(`${nameOf(context, target.key)} is not on the canvas.`);

  const sheets = await context.originalStylesheets();
  if (!sheets || sheets.length === 0) return fail("The stylesheets of the page could not be read.");

  const canvas = box.closest(".np-canvas");
  const width = canvas?.clientWidth || window.innerWidth;
  const height = canvas?.clientHeight || window.innerHeight;
  const active = fileRules(sheets).filter((rule) => rule.media.every((query) => mediaMatches(query, width, height)));

  const { nodeClasses, isNodeBox } = nodeBoxes(context);

  let left = MAX_DECLARATIONS;
  const elements = partsOf(box, isNodeBox).flatMap((element) => {
    const rules = winners(element, active)
      .map((rule) => {
        const entries = Object.entries(rule.declarations).slice(0, Math.max(left, 0));
        left -= entries.length;
        return { ...rule, declarations: Object.fromEntries(entries) };
      })
      .filter((rule) => Object.keys(rule.declarations).length > 0);
    return rules.length > 0 ? [{ element: labelOf(element, nodeClasses), rules }] : [];
  });

  return {
    ok: true,
    lines: [],
    result: { width, elements, ...(left <= 0 && { cut: "The list is cut. Ask for a node with fewer parts." }), note: NOTE },
  };
}
