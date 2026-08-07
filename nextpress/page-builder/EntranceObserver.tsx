"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

// Without JavaScript nothing plays the paused animations, so they run at once.
const NO_SCRIPT_CSS = "[class*='np-'] { animation-play-state: running !important; }";

function pausedEntranceAnimations(): CSSAnimation[] {
  return document
    .getAnimations()
    .filter(
      (animation): animation is CSSAnimation =>
        animation instanceof CSSAnimation &&
        animation.animationName.startsWith("np-") &&
        animation.playState === "paused"
    );
}

// The trigger line in percent of the screen height above its bottom, from the
// page CSS. Custom CSS can set any text, and a bad margin throws.
function offsetOf(element: Element): number {
  const offset = Number.parseFloat(getComputedStyle(element).getPropertyValue("--np-entrance-offset"));
  return Number.isFinite(offset) ? Math.min(Math.max(offset, 0), 100) : 0;
}

// Plays each paused entrance animation when its element passes its trigger
// line. `refresh` makes it search again, for the canvas after a setting change.
export default function EntranceObserver({ refresh }: { refresh?: unknown }) {
  const pathname = usePathname();

  useEffect(() => {
    const animations = pausedEntranceAnimations();
    if (typeof IntersectionObserver === "undefined") {
      animations.forEach((animation) => animation.play());
      return;
    }

    // One observer for each offset, because the margin belongs to the observer.
    const byOffset = new Map<number, Map<Element, CSSAnimation>>();
    for (const animation of animations) {
      const element = (animation.effect as KeyframeEffect | null)?.target;
      if (!element) continue;
      const offset = offsetOf(element);
      if (!byOffset.has(offset)) byOffset.set(offset, new Map());
      byOffset.get(offset)!.set(element, animation);
    }

    const observers = [...byOffset].map(([offset, byElement]) => {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            byElement.get(entry.target)?.play();
            observer.unobserve(entry.target);
          }
        },
        { rootMargin: `0px 0px -${offset}% 0px`, threshold: 0 }
      );
      byElement.forEach((_animation, element) => observer.observe(element));
      return observer;
    });
    return () => observers.forEach((observer) => observer.disconnect());
  }, [pathname, refresh]);

  return (
    <noscript>
      <style>{NO_SCRIPT_CSS}</style>
    </noscript>
  );
}
