// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import HeroLead from "../../nextpress/themes/nextpress-2026/src/HeroLead";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const settings = {
  content: "A CMS system for {target}\nSecond line",
  replacements: [{ replacementContent: "ab" }, { replacementContent: "cd" }],
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function mount() {
  const host = document.createElement("div");
  act(() => createRoot(host).render(<HeroLead settings={settings} />));
  return host;
}

const typedText = (host: HTMLElement) => host.querySelector(".np-hero-lead__typed")?.textContent;

test("each new line is its own line, and the first replacement shows at the start", () => {
  const host = mount();
  expect(host.querySelector("h1.np-hero-lead")).not.toBeNull();
  expect(host.querySelectorAll(".np-hero-lead__line")).toHaveLength(2);
  expect(host.querySelector(".np-hero-lead__line")?.textContent).toBe("A CMS system for ab");
});

test("it deletes the replacement, then types the next one", () => {
  const host = mount();
  const seen: (string | null | undefined)[] = [];
  for (let step = 0; step < 14; step++) {
    act(() => vi.advanceTimersByTime(step === 0 ? 1600 : 100));
    seen.push(typedText(host));
  }
  expect(seen).toContain("a");
  expect(seen).toContain("");
  expect(seen).toContain("c");
  expect(seen).toContain("cd");
});

test("the caret is marked as waiting while the word is full or empty, and not while it types", () => {
  const host = mount();
  const waiting = () => host.querySelector(".np-hero-lead__typed")?.hasAttribute("data-waiting");

  expect(waiting()).toBe(true);
  act(() => vi.advanceTimersByTime(1600));
  expect(typedText(host)).toBe("ab");
  expect(waiting()).toBe(false);
  act(() => vi.advanceTimersByTime(100));
  act(() => vi.advanceTimersByTime(100));
  expect(typedText(host)).toBe("");
  expect(waiting()).toBe(true);
  act(() => vi.advanceTimersByTime(350));
  expect(waiting()).toBe(false);
});

test("a setting that was never saved uses the defaults", () => {
  const host = document.createElement("div");
  act(() => createRoot(host).render(<HeroLead settings={{}} />));
  expect(host.textContent).toBe("A CMS system for creators");
});
