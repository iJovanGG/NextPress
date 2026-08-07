"use client";

import type { MouseEvent } from "react";
import { setModeBodyClass } from "nextpress/exports";
import s from "./DarkModeToggle.module.css";

// The nearest mode class wins: the body on a page, the canvas box in the builder.
function isDark(button: HTMLElement): boolean {
  const mode = button.closest(".dark, .light");
  if (mode) return mode.classList.contains("dark");
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function toggle(event: MouseEvent<HTMLButtonElement>) {
  setModeBodyClass(isDark(event.currentTarget) ? "light" : "dark");
}

export default function DarkModeToggle() {
  return (
    <button type="button" className={s.button} aria-label="Switch between light and dark mode" onClick={toggle}>
      <svg className={s.sun} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
      </svg>
      <svg className={s.moon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" />
      </svg>
    </button>
  );
}
