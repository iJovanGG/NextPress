"use client";

import { createElement, useEffect, useState } from "react";
import { COUNTER_LABEL_TAGS, SEPARATORS, formatCount, numberIn } from "../media";
import { oneOf } from "../basic";
import { prefersReducedMotion } from "./motion";

const LIMIT = 1_000_000_000;

export default function CounterElement({
  settings = {},
}: {
  settings?: Record<string, unknown>;
  [prop: string]: unknown;
}) {
  const start = numberIn(settings.start, -LIMIT, LIMIT, 0);
  const end = numberIn(settings.end, -LIMIT, LIMIT, 100);
  const duration = numberIn(settings.duration, 0, 60, 2);
  const decimals = Math.round(numberIn(settings.decimals, 0, 3, 0));
  const separator = oneOf(SEPARATORS, settings.separator, "comma");
  const prefix = String(settings.prefix ?? "");
  const suffix = String(settings.suffix ?? "");
  const label = String(settings.label ?? "");
  const respectReducedMotion = settings.respectReducedMotion === true;
  const labelAbove = settings.labelPosition === "above";

  // The server HTML holds the final number; the browser swaps it for a count.
  const [value, setValue] = useState(end);
  const [host, setHost] = useState<HTMLElement | null>(null);

  // Every setting is a dependency, so the canvas counts again after any change.
  // On a visitor's page the settings never change, so it counts once.
  useEffect(() => {
    if (!host || (respectReducedMotion && prefersReducedMotion())) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restarts the count when a setting changes.
      setValue(end);
      return;
    }

    let frame = 0;
    let observer: IntersectionObserver | undefined;
    setValue(start);

    const run = () => {
      const began = performance.now();
      const step = (now: number) => {
        const progress = duration === 0 ? 1 : Math.min((now - began) / (duration * 1000), 1);
        setValue(start + (end - start) * progress);
        if (progress < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };

    if (typeof IntersectionObserver === "undefined") {
      run();
    } else {
      observer = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer?.disconnect();
        run();
      });
      observer.observe(host);
    }

    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [host, start, end, duration, decimals, separator, prefix, suffix, label, respectReducedMotion]);

  const labelElement =
    label &&
    createElement(oneOf(COUNTER_LABEL_TAGS, settings.labelTag, "p"), { className: "np-core-counter__label" }, label);

  return (
    <>
      {labelAbove && labelElement}
      <div className="np-core-counter__number text-[3rem] leading-[1.1] font-normal tabular-nums" ref={setHost}>
        {prefix && <span className="np-core-counter__prefix">{prefix}</span>}
        <span className="np-core-counter__value">{formatCount(value, decimals, separator)}</span>
        {suffix && <span className="np-core-counter__suffix">{suffix}</span>}
      </div>
      {!labelAbove && labelElement}
    </>
  );
}
