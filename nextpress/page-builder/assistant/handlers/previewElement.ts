import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { CANVAS_SCOPE } from "NextPress/components/input-controls/canvasScope";
import { typeClass } from "NextPress/page-builder/element-settings/pageCss";
import { resolveSettings } from "NextPress/page-builder/element-settings/settings";
import type { BuilderElementComponent } from "NextPress/page-builder/registry/builderComponents";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import { layoutOf, ownTexts, spacingOf } from "./measureBox";
import { simplifyHtml } from "./simplifyHtml";

export interface ElementPreview {
  html: string;
  // What the page CSS gives the element with its default settings.
  computedStyle: ReturnType<typeof spacingOf> & { layout?: ReturnType<typeof layoutOf>; texts: ReturnType<typeof ownTexts> };
}

// Draws the element with its default settings in a hidden box inside the canvas, so the page CSS
// applies, and reads the markup and the styles. The box is removed on return, and the result is
// undefined for an element that cannot draw alone.
export function previewElement(
  element: SerializedPageElement,
  component: BuilderElementComponent | undefined
): ElementPreview | undefined {
  if (!component || element.hasInitialData) return undefined;

  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;left:-9999px;top:0;width:800px;visibility:hidden;pointer-events:none";
  (document.querySelector(`.${CANVAS_SCOPE}`) ?? document.body).append(probe);
  // An element that fails to draw is a missing preview, not an error of the chat.
  const root = createRoot(probe, { onUncaughtError: () => {}, onCaughtError: () => {}, onRecoverableError: () => {} });
  try {
    const className = typeClass(element.id);
    const props = { settings: resolveSettings(element.settings, {}), documentContext: "builder", selected: false };
    flushSync(() =>
      root.render(
        element.elementType === "structural"
          ? createElement(component, { ...props, elementId: element.id, label: element.label, className })
          : createElement("div", { className }, createElement(component, props))
      )
    );

    const box = probe.firstElementChild;
    if (!box) return undefined;
    // The children go into the box, or into an inner box such as the one of a boxed container.
    const layout = layoutOf(box) ?? (box.firstElementChild ? layoutOf(box.firstElementChild) : undefined);
    return {
      html: simplifyHtml(box, () => undefined),
      computedStyle: { ...spacingOf(box), ...(layout && { layout }), texts: ownTexts(box, () => false) },
    };
  } finally {
    flushSync(() => root.unmount());
    probe.remove();
  }
}
