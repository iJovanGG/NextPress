// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import CarouselElement from "NextPress/page-builder/elements/components/CarouselElement";
import CounterElement from "NextPress/page-builder/elements/components/CounterElement";
import GalleryElement from "NextPress/page-builder/elements/components/GalleryElement";

function picture(name: string) {
  return {
    filename: `${name}.jpg`,
    mimeType: "image/jpeg",
    size: 1,
    alt: name,
    sizes: {
      full: { key: `uploads/${name}.jpg`, width: 2000, height: 1000 },
      large: { key: `uploads/${name}-large.webp`, width: 1200, height: 600 },
    },
  };
}

const IMAGES = [picture("a"), picture("b"), picture("c")];

let reducedMotion = false;

beforeEach(() => {
  vi.useFakeTimers();
  reducedMotion = false;
  window.matchMedia = ((query: string) => ({
    matches: reducedMotion && query.includes("prefers-reduced-motion"),
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.style.overflow = "";
});

describe("gallery lightbox", () => {
  function open(settings: Record<string, unknown> = {}) {
    render(<GalleryElement settings={{ images: IMAGES, ...settings }} documentContext="live" />);
    const item = screen.getAllByRole("link")[1];
    fireEvent.click(item);
    return item;
  }

  test("a click opens the full size of that image", () => {
    open();

    expect(screen.getByRole("dialog").querySelector("img")!.getAttribute("src")).toBe("/uploads/b.jpg");
  });

  test("focus moves into the lightbox and back, and the page scroll is locked meanwhile", () => {
    render(<GalleryElement settings={{ images: IMAGES }} documentContext="live" />);
    const item = screen.getAllByRole("link")[1];
    item.focus();
    fireEvent.click(item);

    expect(document.activeElement).toBe(screen.getByLabelText("Close"));
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(item);
    expect(document.body.style.overflow).toBe("");
  });

  test("the arrow keys move between images and wrap around", () => {
    open();
    const shown = () => screen.getByRole("dialog").querySelector("img")!.getAttribute("src");

    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(shown()).toBe("/uploads/c.jpg");
    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(shown()).toBe("/uploads/a.jpg");
    fireEvent.keyDown(document, { key: "ArrowLeft" });
    expect(shown()).toBe("/uploads/c.jpg");
  });

  test("the close, previous and next buttons work", () => {
    open();

    fireEvent.click(screen.getByLabelText("Previous image"));
    expect(screen.getByRole("dialog").querySelector("img")!.getAttribute("src")).toBe("/uploads/a.jpg");
    fireEvent.click(screen.getByLabelText("Next image"));
    expect(screen.getByRole("dialog").querySelector("img")!.getAttribute("src")).toBe("/uploads/b.jpg");
    fireEvent.click(screen.getByLabelText("Close"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("it does not open in the canvas", () => {
    render(<GalleryElement settings={{ images: IMAGES }} documentContext="builder" />);

    expect(screen.queryAllByRole("link")).toHaveLength(0);
    fireEvent.click(document.querySelector(".np-core-gallery__item")!);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("it does not open when the setting is off", () => {
    render(<GalleryElement settings={{ images: IMAGES, lightbox: false }} documentContext="live" />);

    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
});

describe("carousel navigation", () => {
  function carousel(settings: Record<string, unknown> = {}, props: { selected?: boolean } = {}) {
    const element = (next: Record<string, unknown>, selected?: boolean) => (
      <CarouselElement settings={{ images: IMAGES, ...next }} documentContext="live" selected={selected} />
    );
    const result = render(element(settings, props.selected));
    return {
      ...result,
      update: (next: Record<string, unknown>, selected?: boolean) => result.rerender(element(next, selected)),
    };
  }

  const dots = () => [...document.querySelectorAll(".np-core-carousel__dot")];
  const active = () => dots().findIndex((dot) => dot.classList.contains("np-core-carousel__dot--active"));
  const slides = () => document.querySelectorAll(".np-core-carousel__slide");
  const viewport = () => document.querySelector(".np-core-carousel__viewport")!;
  const tick = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const swipe = (from: number, to: number) => {
    fireEvent.pointerDown(viewport(), { clientX: from, pointerType: "touch", pointerId: 1 });
    fireEvent.pointerMove(viewport(), { clientX: to, pointerType: "touch", pointerId: 1 });
    fireEvent.pointerUp(viewport(), { clientX: to, pointerType: "touch", pointerId: 1 });
  };

  test("the next arrow moves to the next slide and moves the active dot", () => {
    carousel();

    fireEvent.click(screen.getByLabelText("Next slide"));

    expect(active()).toBe(1);
  });

  test("a dot moves to its slide", () => {
    carousel();

    fireEvent.click(dots()[2]);

    expect(active()).toBe(2);
  });

  test("rewind goes back to the first slide after the last", () => {
    carousel();

    fireEvent.click(dots()[2]);
    fireEvent.click(screen.getByLabelText("Next slide"));

    expect(active()).toBe(0);
  });

  test("previous from the first slide rewinds to the last", () => {
    carousel();

    fireEvent.click(screen.getByLabelText("Previous slide"));

    expect(active()).toBe(2);
  });

  test("without rewind the arrows stop at each end", () => {
    carousel({ rewind: false });
    const next = screen.getByLabelText("Next slide") as HTMLButtonElement;
    const prev = screen.getByLabelText("Previous slide") as HTMLButtonElement;

    expect(prev.disabled).toBe(true);
    fireEvent.click(dots()[2]);
    expect(next.disabled).toBe(true);
  });

  test("arrows and dots can be turned off", () => {
    carousel({ arrows: false, dots: false });

    expect(screen.queryByLabelText("Next slide")).toBeNull();
    expect(dots()).toHaveLength(0);
  });

  test("a swipe left moves to the next slide and a swipe right to the previous", () => {
    carousel();

    swipe(200, 100);
    expect(active()).toBe(1);
    swipe(100, 200);
    expect(active()).toBe(0);
  });

  test("a short pointer move is a tap and does not move the slide", () => {
    carousel();

    swipe(200, 180);

    expect(active()).toBe(0);
  });

  test("a mouse swipe does nothing when mouse drag is off", () => {
    carousel({ mouseDrag: false });

    fireEvent.pointerDown(viewport(), { clientX: 200, pointerType: "mouse", button: 0, pointerId: 1 });
    fireEvent.pointerMove(viewport(), { clientX: 100, pointerType: "mouse", pointerId: 1 });
    fireEvent.pointerUp(viewport(), { clientX: 100, pointerType: "mouse", pointerId: 1 });

    expect(active()).toBe(0);
  });

  test("the arrow keys move the slide", () => {
    carousel();

    fireEvent.keyDown(viewport(), { key: "ArrowRight" });
    expect(active()).toBe(1);
    fireEvent.keyDown(viewport(), { key: "ArrowLeft" });
    expect(active()).toBe(0);
  });

  describe("infinite loop", () => {
    test("the slides are cloned at both ends and the clones are hidden from assistive tech", () => {
      carousel({ loop: true });

      expect(slides()).toHaveLength(3 + 2 * 2);
      expect(document.querySelectorAll('.np-core-carousel__slide[aria-hidden="true"]')).toHaveLength(4);
    });

    test("previous before the first slide shows the last dot, and next after it shows the first", () => {
      carousel({ loop: true });

      fireEvent.click(screen.getByLabelText("Previous slide"));
      expect(active()).toBe(2);
      tick(500);
      fireEvent.click(screen.getByLabelText("Next slide"));
      expect(active()).toBe(0);
    });

    test("a view wider than all the slides is filled with repeated clones", () => {
      // The track holds 10 slides of 100px, and there are only 3 slides.
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1000);
      vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
      carousel({ loop: true });

      const labels = [...slides()].map((slide) => slide.getAttribute("aria-label"));
      expect(labels).toHaveLength(3 + 2 * 11);
      expect(labels.slice(0, 4)).toEqual(["2 of 3", "3 of 3", "1 of 3", "2 of 3"]);
      expect(labels.slice(14, 18)).toEqual(["1 of 3", "2 of 3", "3 of 3", "1 of 3"]);
      vi.restoreAllMocks();
    });

    test("the arrows are never disabled", () => {
      carousel({ loop: true, rewind: false });

      expect((screen.getByLabelText("Previous slide") as HTMLButtonElement).disabled).toBe(false);
    });
  });

  describe("fade", () => {
    test("only the active slide is visible, and the others are hidden from assistive tech", () => {
      carousel({ effect: "fade" });

      fireEvent.click(screen.getByLabelText("Next slide"));

      expect(slides()[1].classList.contains("opacity-100")).toBe(true);
      expect(slides()[0].classList.contains("opacity-0")).toBe(true);
      expect(slides()[0].getAttribute("aria-hidden")).toBe("true");
    });
  });

  test("the active slide has a class", () => {
    carousel({ center: true });

    fireEvent.click(dots()[1]);

    expect(slides()[1].classList.contains("np-core-carousel__slide--active")).toBe(true);
  });

  describe("autoplay", () => {
    test("it advances after the delay", () => {
      carousel({ autoplay: true, delay: 2 });

      tick(1900);
      expect(active()).toBe(0);
      tick(200);
      expect(active()).toBe(1);
      tick(2000);
      expect(active()).toBe(2);
    });

    test("it does not run when autoplay is off", () => {
      carousel({ autoplay: false });

      tick(60000);

      expect(active()).toBe(0);
    });

    test.each([
      ["an arrow", () => fireEvent.click(screen.getByLabelText("Next slide"))],
      ["a dot", () => fireEvent.click(dots()[1])],
      ["a swipe", () => swipe(200, 100)],
      ["an arrow key", () => fireEvent.keyDown(viewport(), { key: "ArrowRight" })],
    ])("it stops for good after %s", (_name, use) => {
      carousel({ autoplay: true, delay: 1 });

      use();
      const before = active();
      tick(10000);

      expect(active()).toBe(before);
    });

    test("it pauses while the carousel has focus and resumes on blur", () => {
      carousel({ autoplay: true, delay: 1 });
      const track = viewport() as HTMLElement;

      act(() => track.focus());
      tick(5000);
      expect(active()).toBe(0);

      act(() => track.blur());
      tick(1100);
      expect(active()).toBe(1);
    });

    test("it pauses while the pointer is over it with pauseOnHover", () => {
      carousel({ autoplay: true, delay: 1 });
      const region = screen.getByRole("region");

      fireEvent.mouseEnter(region);
      tick(5000);
      expect(active()).toBe(0);

      fireEvent.mouseLeave(region);
      tick(1100);
      expect(active()).toBe(1);
    });

    test("the pointer does not pause it without pauseOnHover", () => {
      carousel({ autoplay: true, delay: 1, pauseOnHover: false });

      fireEvent.mouseEnter(screen.getByRole("region"));
      tick(1100);

      expect(active()).toBe(1);
    });

    test("it pauses while the element is selected in the builder", () => {
      const { update } = carousel({ autoplay: true, delay: 1 }, { selected: true });

      tick(5000);
      expect(active()).toBe(0);

      update({ autoplay: true, delay: 1 }, false);
      tick(1100);
      expect(active()).toBe(1);
    });

    test("it does not start with reduced motion", () => {
      reducedMotion = true;
      carousel({ autoplay: true, delay: 1 });

      tick(10000);

      expect(active()).toBe(0);
    });

    test("it starts with reduced motion when the setting is off", () => {
      reducedMotion = true;
      carousel({ autoplay: true, delay: 1, respectReducedMotion: false });

      tick(1100);

      expect(active()).toBe(1);
    });

    test("without rewind it stays on the last slide", () => {
      carousel({ autoplay: true, delay: 1, rewind: false });

      for (let second = 0; second < 10; second++) tick(1000);

      expect(active()).toBe(2);
    });
  });
});

describe("counter", () => {
  type Observer = { callback: IntersectionObserverCallback; disconnected: boolean };
  let observers: Observer[];

  beforeEach(() => {
    observers = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        entry: Observer;
        constructor(callback: IntersectionObserverCallback) {
          this.entry = { callback, disconnected: false };
          observers.push(this.entry);
        }
        observe() {}
        disconnect() {
          this.entry.disconnected = true;
        }
      }
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  const value = () => document.querySelector(".np-core-counter__value")!.textContent;
  const comesIntoView = () =>
    act(() => {
      for (const observer of observers.filter((entry) => !entry.disconnected)) {
        observer.callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
      }
    });
  const tick = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  test("it shows the start, then counts to the end once it is in view", () => {
    render(<CounterElement settings={{ start: 0, end: 1000, duration: 2 }} />);

    expect(value()).toBe("0");
    tick(5000);
    expect(value()).toBe("0");

    comesIntoView();
    tick(1000);
    const halfway = Number(value()!.replace(",", ""));
    expect(halfway).toBeGreaterThan(400);
    expect(halfway).toBeLessThan(600);

    tick(1100);
    expect(value()).toBe("1,000");
  });

  test("it counts one time only", () => {
    render(<CounterElement settings={{ start: 0, end: 50, duration: 1 }} />);
    comesIntoView();
    tick(1200);

    comesIntoView();
    tick(1200);

    expect(value()).toBe("50");
    expect(observers.filter((entry) => !entry.disconnected)).toHaveLength(0);
  });

  test("with reduced motion and the setting on it shows only the final number", () => {
    reducedMotion = true;
    render(<CounterElement settings={{ start: 0, end: 1000, duration: 2, respectReducedMotion: true }} />);

    expect(value()).toBe("1,000");
    expect(observers).toHaveLength(0);
  });

  test("with reduced motion and no setting it still counts, because the setting is off by default", () => {
    reducedMotion = true;
    render(<CounterElement settings={{ start: 0, end: 100, duration: 2 }} />);

    comesIntoView();
    tick(1000);

    expect(value()).toBe("50");
  });

  test("turning the setting off in the canvas makes it count without a reload", () => {
    reducedMotion = true;
    const { rerender } = render(
      <CounterElement settings={{ start: 0, end: 100, duration: 2, respectReducedMotion: true }} />
    );
    expect(value()).toBe("100");

    rerender(<CounterElement settings={{ start: 0, end: 100, duration: 2, respectReducedMotion: false }} />);
    comesIntoView();
    tick(1000);

    expect(value()).toBe("50");
  });

  test("the label is below the number by default, and above it with the position setting", () => {
    const { container, rerender } = render(<CounterElement settings={{ label: "Clients" }} />);
    const firstClass = () => container.firstElementChild!.className;

    expect(firstClass()).toContain("np-core-counter__number");
    rerender(<CounterElement settings={{ label: "Clients", labelPosition: "above" }} />);
    expect(firstClass()).toContain("np-core-counter__label");
  });

  test("the label tag setting sets the tag", () => {
    render(<CounterElement settings={{ label: "Clients", labelTag: "h4" }} />);

    expect(document.querySelector("h4.np-core-counter__label")!.textContent).toBe("Clients");
  });

  test("the format applies while it counts", () => {
    render(<CounterElement settings={{ start: 0, end: 10, decimals: 1, prefix: "$", suffix: "+" }} />);

    comesIntoView();
    tick(5000);

    expect(value()).toBe("10.0");
    expect(document.querySelector(".np-core-counter__prefix")!.textContent).toBe("$");
  });

  test("in the canvas it counts again after a change to its settings", () => {
    const { rerender } = render(<CounterElement settings={{ start: 0, end: 100, duration: 1 }} />);
    comesIntoView();
    tick(1200);
    expect(value()).toBe("100");

    rerender(<CounterElement settings={{ start: 0, end: 200, duration: 1 }} />);
    expect(value()).toBe("0");

    comesIntoView();
    tick(1200);
    expect(value()).toBe("200");
  });
});
