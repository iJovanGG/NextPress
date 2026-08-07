"use client";

import { useEffect, useRef } from "react";
import { PENDING_SCRIPT_TYPE } from "../pendingScripts";

const started = new WeakSet<HTMLElement>();

// Replaces each pending script with a fresh copy so the browser runs it. A
// script with `src` finishes loading before the next one is inserted.
async function runScripts(container: HTMLElement) {
  for (const pending of container.querySelectorAll(`script[type="${PENDING_SCRIPT_TYPE}"]`)) {
    const copy = document.createElement("script");
    for (const { name, value } of pending.attributes) {
      if (name !== "type" && name !== "data-np-type") copy.setAttribute(name, value);
    }
    const type = pending.getAttribute("data-np-type");
    if (type !== null) copy.setAttribute("type", type);
    copy.text = pending.textContent ?? "";

    if (copy.src) {
      await new Promise<void>((resolve) => {
        copy.addEventListener("load", () => resolve());
        copy.addEventListener("error", () => resolve());
        pending.replaceWith(copy);
      });
    } else {
      pending.replaceWith(copy);
    }
  }
}

export default function HtmlContent({ html }: { html: string }) {
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = content.current;
    // The guard keeps a development double effect from running a script twice.
    if (!container || started.has(container)) return;
    started.add(container);
    void runScripts(container);
  }, []);

  return (
    <div
      ref={content}
      className="np-core-html__content flow-root"
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
