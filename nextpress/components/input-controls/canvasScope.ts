// The class of the canvas box that the page CSS styles.
export const CANVAS_SCOPE = "np-canvas";

// The attribute of a builder control inside the canvas. The page CSS stops at it.
export const BUILDER_UI = "data-builder-ui";

// The CSS inside the canvas scope, so it reaches neither the cpanel nor the
// builder controls. Empty CSS stays empty.
export function canvasScoped(css: string): string {
  return css === "" ? "" : `@scope (.${CANVAS_SCOPE}) to ([${BUILDER_UI}]) {\n${css}\n}`;
}
