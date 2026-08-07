// The same as the default in manifest.json: the builder does not store a default, so an untouched setting is missing.
const DEFAULT_TEXT = "Scroll down";

const DURATION = 800;

// A pasted "#name" works too.
function targetId(raw: unknown): string {
  return String(raw ?? "").trim().replace(/^#/, "");
}

// The page itself, or in the builder the canvas box that scrolls.
function scrollParent(element: HTMLElement): HTMLElement {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if ((overflowY === "auto" || overflowY === "scroll") && parent.scrollHeight > parent.clientHeight) return parent;
  }
  return document.scrollingElement as HTMLElement;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// Animated here, because the browser skips scroll-behavior "smooth" when the system turns animations off.
function scrollToTop(target: HTMLElement) {
  const scroller = scrollParent(target);
  const start = scroller.scrollTop;
  const scrollerTop = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
  const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  const distance = target.getBoundingClientRect().top - scrollerTop - margin;
  const startTime = performance.now();

  const step = (now: number) => {
    const progress = Math.min((now - startTime) / DURATION, 1);
    scroller.scrollTop = start + distance * easeInOut(progress);
    if (progress < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export default function render({ settings = {} }: { settings?: Record<string, unknown> }) {
  const text = String(settings.text ?? DEFAULT_TEXT);
  const target = targetId(settings.targetId);

  const scroll = () => {
    const element = target === "" ? null : document.getElementById(target);
    if (element) scrollToTop(element);
  };

  return (
    <button type="button" className="np-scroll-down" aria-label={text || "Scroll down"} onClick={scroll}>
      {text !== "" && <span className="np-scroll-down__text">{text}</span>}
      <span className="np-scroll-down__mouse" aria-hidden="true">
        <span className="np-scroll-down__wheel" />
      </span>
    </button>
  );
}
