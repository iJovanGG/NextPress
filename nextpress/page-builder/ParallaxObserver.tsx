"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

interface Size {
  width: number;
  height: number;
}

// The image size and top that keep the box covered while the image moves at
// (1 - speed) of the scroll. `top` is the box top in the viewport.
export function parallaxLayout(
  box: Size & { top: number },
  image: Size,
  viewportHeight: number,
  speed: number
): Size & { y: number } {
  // The most the image moves from its centre while the box is on screen.
  const travel = (speed * (viewportHeight + box.height)) / 2;
  const scale = Math.max(box.width / image.width, (box.height + 2 * travel) / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  const shift = speed * (viewportHeight / 2 - (box.top + box.height / 2));
  return { width, height, y: (box.height - height) / 2 + shift };
}

// The speed from the page CSS, 0 when off. Custom CSS can set any text.
function speedOf(element: Element): number {
  const percent = Number.parseFloat(getComputedStyle(element).getPropertyValue("--np-parallax"));
  return Number.isFinite(percent) ? Math.min(Math.max(percent, 0), 100) / 100 : 0;
}

// The first url() of a computed background-image, also inside image-set().
function firstUrl(backgroundImage: string): string | undefined {
  return /url\(\s*(["']?)(.*?)\1\s*\)/.exec(backgroundImage)?.[2];
}

const NODE_CLASS = /^np-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// The image moves from where it is when the box enters at the bottom of the
// screen to where it is when the box leaves at the top.
function parallaxRules(nodeClass: string, element: HTMLElement, image: Size): string {
  const speed = speedOf(element);
  const box = { width: element.clientWidth, height: element.clientHeight };
  if (speed === 0 || box.width === 0 || box.height === 0) return "";

  const viewport = window.innerHeight;
  const from = parallaxLayout({ ...box, top: viewport }, image, viewport, speed);
  // The page CSS already draws an image that the height sizes.
  if (from.height <= box.height + speed * (viewport + box.height) + 0.5) return "";
  const to = parallaxLayout({ ...box, top: -box.height }, image, viewport, speed);
  const name = `${nodeClass}-parallax`;
  return (
    `@keyframes ${name} { from { background-position-y: ${from.y}px; } to { background-position-y: ${to.y}px; } }\n` +
    `.${nodeClass} { background-size: ${from.width}px ${from.height}px; --np-parallax-name: ${name}; }`
  );
}

// Sizes the parallax image of a box so wide that the width sets the size,
// which the page CSS cannot compute. The rules go in a stylesheet of its own,
// so the HTML stays as the server sent it.
export default function ParallaxObserver() {
  const pathname = usePathname();

  useEffect(() => {
    if (!CSS.supports("animation-timeline", "view()")) return;

    const sheet = new CSSStyleSheet();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    const items: { nodeClass: string; element: HTMLElement; image: Size }[] = [];
    let frame = 0;
    let stopped = false;

    const update = () => {
      frame = 0;
      sheet.replaceSync(items.map((item) => parallaxRules(item.nodeClass, item.element, item.image)).join("\n"));
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(update);
    };
    const resizes = new ResizeObserver(schedule);

    const add = (nodeClass: string, element: HTMLElement, image: Size) => {
      items.push({ nodeClass, element, image });
      resizes.observe(element);
    };

    // shortcut: finds only the elements that have parallax at load, so one set only on a narrower viewport starts after a reload.
    for (const element of document.querySelectorAll<HTMLElement>("[class*='np-']")) {
      const nodeClass = [...element.classList].find((name) => NODE_CLASS.test(name));
      if (!nodeClass || speedOf(element) === 0) continue;
      const ratio = Number.parseFloat(getComputedStyle(element).getPropertyValue("--np-parallax-ratio"));
      if (ratio > 0) {
        add(nodeClass, element, { width: ratio, height: 1 });
        continue;
      }
      // A file with no saved size, such as an SVG, is measured when it loads.
      const url = firstUrl(getComputedStyle(element).backgroundImage);
      if (!url) continue;
      const image = new Image();
      image.src = url;
      image
        .decode()
        .then(() => {
          if (stopped || image.naturalWidth === 0) return;
          add(nodeClass, element, { width: image.naturalWidth, height: image.naturalHeight });
        })
        .catch(() => {});
    }

    // The screen height sets the travel, and the box size does not change with it.
    window.addEventListener("resize", schedule);
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      resizes.disconnect();
      window.removeEventListener("resize", schedule);
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((entry) => entry !== sheet);
    };
  }, [pathname]);

  return null;
}
