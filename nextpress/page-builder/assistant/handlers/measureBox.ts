import { BUILDER_UI } from "NextPress/components/input-controls/canvasScope";

const MAX_TEXTS = 8;
const TEXT_LENGTH = 40;

// "10px 10px 10px 10px" becomes "10px", as CSS writes the shorthand.
function shorthand(values: string[]): string {
  const [top, right, bottom, left] = values.map((value) => (value && value !== "0" ? value : "0px"));
  if (left !== right) return `${top} ${right} ${bottom} ${left}`;
  if (top !== bottom) return `${top} ${right} ${bottom}`;
  return top === right ? top : `${top} ${right}`;
}

const SIDES = ["top", "right", "bottom", "left"];

export function spacingOf(box: Element) {
  const style = getComputedStyle(box);
  return {
    padding: shorthand(SIDES.map((side) => style.getPropertyValue(`padding-${side}`))),
    margin: shorthand(SIDES.map((side) => style.getPropertyValue(`margin-${side}`))),
  };
}

export function layoutOf(holder: Element) {
  const style = getComputedStyle(holder);
  if (!/flex|grid/.test(style.display)) return undefined;
  return {
    display: style.display,
    ...(style.display.includes("flex")
      ? { flexDirection: style.flexDirection, flexWrap: style.flexWrap }
      : { gridTemplateColumns: style.gridTemplateColumns }),
    justifyContent: style.justifyContent,
    alignItems: style.alignItems,
    rowGap: style.rowGap,
    columnGap: style.columnGap,
  };
}

// The elements of the box with text of their own, without nested node boxes and the builder chrome.
export function ownTexts(box: Element, isNodeBox: (element: Element) => boolean) {
  const texts: Element[] = [];
  const visit = (element: Element) => {
    const children = Array.from(element.childNodes);
    if (children.some((child) => child.nodeType === 3 && child.textContent?.trim())) texts.push(element);
    for (const child of children) {
      if (child.nodeType === 1 && !isNodeBox(child as Element) && !(child as Element).hasAttribute(BUILDER_UI)) {
        visit(child as Element);
      }
    }
  };
  visit(box);
  return texts.slice(0, MAX_TEXTS).map((element) => {
    const style = getComputedStyle(element);
    const own = Array.from(element.childNodes)
      .filter((child) => child.nodeType === 3)
      .map((child) => child.textContent)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    return {
      tag: element.tagName.toLowerCase(),
      text: own.length > TEXT_LENGTH ? `${own.slice(0, TEXT_LENGTH)}...` : own,
      fontFamily: style.fontFamily,
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      lineHeight: style.lineHeight,
      textAlign: style.textAlign,
      color: style.color,
    };
  });
}
