import { domToCanvas } from "modern-screenshot";
import { BUILDER_UI, CANVAS_SCOPE } from "NextPress/components/input-controls/canvasScope";
import { HOVER_PREVIEW, nodeClass } from "NextPress/page-builder/element-settings/pageCss";
import { boxOf } from "./handlers/canvasTools";
import { fitWithin, MAX_IMAGES, planPageCapture } from "./imageSize";

export type CaptureResult = { images: string[] } | { error: string };

const JPEG_QUALITY = 0.85;

// The first background behind the element that is not transparent, as the visitor sees it.
function backgroundBehind(element: Element): string {
  for (let at: Element | null = element; at; at = at.parentElement) {
    const color = getComputedStyle(at).backgroundColor;
    if (color && color !== "transparent" && !/rgba\(.*,\s*0\)$/.test(color)) return color;
  }
  return element.closest(".dark") ? "#000000" : "#ffffff";
}

// A node that the image shows with an outline of this color.
export interface Mark {
  key: string;
  color: string;
}

const OUTLINE_WIDTH = 4;

// Outlines the copy of a marked node, inside its box so the edge of the image does not cut it.
// The page itself is not changed.
export function outline(cloned: Node, marks: Mark[]): void {
  if (!(cloned instanceof HTMLElement)) return;
  for (const { key, color } of marks) {
    const cssClass = nodeClass(key);
    if (!cssClass || !cloned.classList.contains(cssClass)) continue;
    cloned.style.outline = `${OUTLINE_WIDTH}px solid ${color}`;
    cloned.style.outlineOffset = `-${OUTLINE_WIDTH}px`;
  }
}

// Draws the element at the scale. The builder controls and the selection outline are left out.
function draw(element: HTMLElement, scale: number, marks: Mark[], page?: { width: number; height: number }) {
  return domToCanvas(element, {
    scale,
    // The canvas loaded each image without CORS, and the browser would reuse that cached answer.
    fetch: { bypassingCache: true },
    filter: (node) => !(node instanceof Element && node.hasAttribute(BUILDER_UI)),
    onCloneEachNode: (cloned) => {
      if (cloned instanceof HTMLElement && cloned.hasAttribute("data-selected")) cloned.style.borderColor = "transparent";
      outline(cloned, marks);
    },
    ...(page && {
      width: page.width,
      height: page.height,
      // The canvas box scrolls, so the copy must be as tall as its content.
      style: { overflow: "visible", height: `${page.height}px`, maxHeight: "none" },
    }),
  });
}

// A JPEG of one rectangle of the canvas, on the background of the page.
function jpegOf(source: HTMLCanvasElement, top: number, height: number, background: string): string {
  const part = document.createElement("canvas");
  part.width = source.width;
  part.height = height;
  const context = part.getContext("2d");
  if (!context) throw new Error("The browser cannot draw images.");
  context.fillStyle = background;
  context.fillRect(0, 0, part.width, part.height);
  context.drawImage(source, 0, top, source.width, height, 0, 0, source.width, height);
  return part.toDataURL("image/jpeg", JPEG_QUALITY);
}

async function captureNode(box: HTMLElement, marks: Mark[]): Promise<string> {
  const rect = box.getBoundingClientRect();
  const size = fitWithin(rect.width, rect.height);
  const canvas = await draw(box, size.width / rect.width, marks);
  return jpegOf(canvas, 0, canvas.height, backgroundBehind(box));
}

async function capturePage(canvasBox: HTMLElement, marks: Mark[]): Promise<CaptureResult> {
  const width = canvasBox.clientWidth;
  const height = canvasBox.scrollHeight;
  const plan = planPageCapture(width, height);
  if (plan === "too long") {
    return { error: `The page needs more than ${MAX_IMAGES} images. Capture its nodes instead.` };
  }
  const canvas = await draw(canvasBox, plan.width / width, marks, { width, height });
  const background = backgroundBehind(canvasBox);
  return { images: plan.parts.map((part) => jpegOf(canvas, part.top, part.height, background)) };
}

// Captures the nodes with the keys, or the whole page without keys. Draws what the canvas
// shows now: the active viewport and mode stay as they are. The marked nodes get an outline.
export async function captureImages(keys?: string[], marks: Mark[] = []): Promise<CaptureResult> {
  // The hover preview is a class on the node, so it comes off while the copy is made.
  const previews = Array.from(document.getElementsByClassName(HOVER_PREVIEW));
  previews.forEach((element) => element.classList.remove(HOVER_PREVIEW));
  try {
    if (!keys) {
      const canvasBox = document.querySelector<HTMLElement>(`.${CANVAS_SCOPE}`);
      return canvasBox ? await capturePage(canvasBox, marks) : { error: "The canvas is not on the screen." };
    }
    const images: string[] = [];
    for (const key of keys) {
      const box = boxOf(key);
      if (!(box instanceof HTMLElement)) return { error: "A node is not on the canvas." };
      images.push(await captureNode(box, marks));
    }
    return { images };
  } catch (error) {
    return { error: `The capture failed: ${error instanceof Error ? error.message : "unknown error"}.` };
  } finally {
    previews.forEach((element) => element.classList.add(HOVER_PREVIEW));
  }
}
