"use client";

import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";
import { carouselSlides, imageSizes, numberIn } from "../media";
import type { DocumentContext } from "NextPress/page-builder/registry/types";
import EmptyMedia from "./EmptyMedia";
import { prefersReducedMotion } from "./motion";
import { OVERLAY_BUTTON } from "./overlayButton";

const ARROW = "absolute top-1/2 -translate-y-1/2 px-3 py-2 text-[1.5rem]";
const DOT =
  "box-border size-3 cursor-pointer rounded-full border p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

// A pointer move shorter than this is a tap, not a swipe.
const SWIPE_PX = 40;

// The wrap-around jump waits this long past the transition so the transition can end first.
const WRAP_GRACE_MS = 30;

const GAP = "var(--np-carousel-gap, 10px)";
const SLIDES = "var(--np-carousel-slides, 1)";
// A slide fills its share of the track, and is never wider than the max width. Percent is of the track.
const SLIDE = `min(var(--np-carousel-max-width, 100%), (100% - (${SLIDES} - 1) * ${GAP}) / ${SLIDES})`;
const STEP = `(${SLIDE} + ${GAP})`;
const CENTER_SHIFT = `((100% - ${SLIDE}) / 2)`;

// Without the neighbors, the carousel is as wide as the slides in view.
const SLIDES_ONLY_WIDTH = "np-core-carousel--slides-only mx-auto";

const wrap = (value: number, size: number) => ((value % size) + size) % size;

export default function CarouselElement({
  settings = {},
  documentContext,
  selected = false,
}: {
  settings?: Record<string, unknown>;
  documentContext?: DocumentContext;
  selected?: boolean;
  [prop: string]: unknown;
}) {
  const items = carouselSlides(settings);
  const captionAbove = settings.captionPosition === "above";
  const fade = settings.effect === "fade";
  const sizes = imageSizes(fade ? 1 : Math.round(numberIn(settings.slidesPerView, 1, 6, 1)));
  const arrows = settings.arrows !== false;
  const dots = settings.dots !== false;
  const rewind = settings.rewind !== false;
  const loop = settings.loop === true;
  // Fade shows one slide, so there are no neighbors to show.
  const showOthers = settings.showOthers === true && !fade;
  const center = (settings.center === true || showOthers) && !fade;
  const mouseDrag = settings.mouseDrag !== false;
  const autoplay = settings.autoplay === true;
  const pauseOnHover = settings.pauseOnHover !== false;
  const respectReducedMotion = settings.respectReducedMotion !== false;
  const delay = numberIn(settings.delay, 1, 30, 5);
  const speedSetting = numberIn(settings.speed, 0, 3, 0.4);

  const count = items.length;
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startX: number; moved: number } | null>(null);
  const measuredPerView = useRef(1);
  const [ready, setReady] = useState(false);
  const [animate, setAnimate] = useState(false);
  const [index, setIndex] = useState(0);
  const [perView, setPerView] = useState(1);
  const [dragPx, setDragPx] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);

  const speed = reduced ? 0 : speedSetting;
  const looping = loop && count > 1;
  const cloned = looping && !fade;
  const clones = cloned ? perView + 1 : 0;
  const last = looping || center || fade ? count - 1 : Math.max(0, count - perView);
  // In a cloned loop the index may rest on a clone (-1 or count) until the jump back.
  const current = cloned ? Math.max(-1, Math.min(index, count)) : Math.min(index, last);
  const activeDot = wrap(current, Math.max(1, count));
  const playing =
    autoplay && count > 1 && !reduced && !stopped && !focused && !(pauseOnHover && hovered) && !selected;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- marks the browser mount, after hydration.
    setReady(true);
    setReduced(respectReducedMotion && prefersReducedMotion());
  }, [respectReducedMotion]);

  useEffect(() => {
    const measure = () => {
      const first = track.current?.firstElementChild as HTMLElement | null;
      if (!track.current || !first?.offsetWidth) return;
      const measured = Math.max(1, Math.round(track.current.clientWidth / first.offsetWidth));
      if (measured === measuredPerView.current) return;
      measuredPerView.current = measured;
      // The clones change with the slides in view; that jump must not animate.
      setAnimate(false);
      setPerView(measured);
    };

    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [count, fade]);

  // After a jump without a transition, read the layout so the style applies, then turn transitions on.
  useEffect(() => {
    if (animate || !ready) return;
    void track.current?.offsetWidth;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- re-enables the transition after a silent jump.
    setAnimate(true);
  }, [animate, ready]);

  // A slide that rests on a clone jumps to its real twin without a transition.
  useEffect(() => {
    if (!cloned || (index >= 0 && index < count)) return;
    const timer = setTimeout(() => {
      setAnimate(false);
      setIndex(wrap(index, count));
    }, speed * 1000 + WRAP_GRACE_MS);
    return () => clearTimeout(timer);
  }, [cloned, index, count, speed]);

  function goTo(target: number) {
    if (cloned) {
      // The jump back from a clone is pending; a second move would leave the clones.
      if (current < 0 || current >= count) return;
      setIndex(target);
      return;
    }
    setIndex(looping ? wrap(target, count) : Math.max(0, Math.min(target, last)));
  }

  const nextIndex = () => (looping ? current + 1 : current >= last ? (rewind ? 0 : current) : current + 1);
  const prevIndex = () => (looping ? current - 1 : current <= 0 ? (rewind ? last : 0) : current - 1);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => goTo(nextIndex()), delay * 1000);
    return () => clearTimeout(timer);
    // goTo and nextIndex read these.
  }, [playing, current, last, rewind, delay, looping]);

  // A user action ends autoplay for good.
  const stopAnd = (target: number) => {
    setStopped(true);
    goTo(target);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (count < 2 || (event.pointerType === "mouse" && (!mouseDrag || event.button !== 0))) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startX: event.clientX, moved: 0 };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current.moved = event.clientX - drag.current.startX;
    if (!fade) setDragPx(drag.current.moved);
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    const moved = drag.current?.moved ?? 0;
    drag.current = null;
    setDragPx(0);
    if (event.type === "pointercancel" || Math.abs(moved) < SWIPE_PX) return;
    // shortcut: one slide per swipe, however far the pointer moved; upgrade to a distance-based step if asked.
    setStopped(true);
    goTo(moved < 0 ? current + 1 : current - 1);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight") stopAnd(nextIndex());
    if (event.key === "ArrowLeft") stopAnd(prevIndex());
  };

  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
  };

  if (count === 0) return documentContext === "builder" ? <EmptyMedia /> : null;

  const entries = items.map((item, position) => ({ ...item, position, clone: false }));
  // The clones repeat the slides as often as needed, so a view wider than all the slides is still full.
  const cloneAt = (position: number) => ({ ...entries[wrap(position, count)], clone: true });
  const slides = cloned
    ? [
        ...Array.from({ length: clones }, (_, k) => cloneAt(k - clones)),
        ...entries,
        ...Array.from({ length: clones }, (_, k) => cloneAt(k)),
      ]
    : entries;
  const offset = clones + current;
  const dragging = dragPx !== 0;

  // Server markup has no style attribute; the transform starts once the browser has mounted.
  const trackStyle =
    ready && !fade
      ? {
          transform: `translateX(calc(${offset} * ${STEP} * -1${center ? ` + ${CENTER_SHIFT}` : ""} + ${dragPx}px))`,
          transition: animate && !dragging ? `transform ${speed}s ease` : "none",
        }
      : undefined;

  return (
    <div
      className={`${autoplay ? "np-core-carousel__wrapper np-core-carousel--autoplay" : "np-core-carousel__wrapper"} relative${showOthers ? "" : ` ${SLIDES_ONLY_WIDTH}`}`}
      role="region"
      aria-roledescription="carousel"
      aria-label="Image carousel"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={onBlur}
    >
      <div
        className="np-core-carousel__viewport touch-pan-y select-none overflow-hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div
          ref={track}
          className={`np-core-carousel__track ${fade ? "grid" : "flex"}`}
          style={trackStyle}
        >
          {slides.map(({ image, header, description, position, clone }, slideIndex) => {
            const caption =
              header || description ? (
                <div className="np-core-carousel__caption py-3 text-center">
                  {header && (
                    <p className="np-core-carousel__header m-0">{header}</p>
                  )}
                  {description && (
                    <p className="np-core-carousel__description m-0">{description}</p>
                  )}
                </div>
              ) : null;
            const active = !clone && position === activeDot;
            const hidden = clone || (fade && !active);
            return (
              <div
                key={slideIndex}
                className={`np-core-carousel__slide${active ? " np-core-carousel__slide--active" : ""}${
                  fade ? ` [grid-area:1/1] transition-opacity ${active ? "opacity-100" : "pointer-events-none opacity-0"}` : ""
                }`}
                style={fade && ready ? { transitionDuration: `${speed}s` } : undefined}
                role="group"
                aria-roledescription="slide"
                aria-label={`${position + 1} of ${count}`}
                aria-hidden={hidden ? true : undefined}
              >
                {captionAbove && caption}
                <img
                  className="np-core-carousel__image pointer-events-none block w-full"
                  src={image.src}
                  srcSet={image.srcSet}
                  sizes={sizes}
                  width={image.width}
                  height={image.height}
                  loading="lazy"
                  draggable={false}
                  alt={image.alt}
                />
                {!captionAbove && caption}
              </div>
            );
          })}
        </div>
      </div>

      {ready && count > 1 && (
        <>
          {arrows && (
            <>
              <button
                type="button"
                className={`np-core-carousel__prev ${OVERLAY_BUTTON} ${ARROW} left-2`}
                aria-label="Previous slide"
                disabled={!looping && !rewind && current === 0}
                onClick={() => stopAnd(prevIndex())}
              >
                ‹
              </button>
              <button
                type="button"
                className={`np-core-carousel__next ${OVERLAY_BUTTON} ${ARROW} right-2`}
                aria-label="Next slide"
                disabled={!looping && !rewind && current >= last}
                onClick={() => stopAnd(nextIndex())}
              >
                ›
              </button>
            </>
          )}
          {dots && (
            <div className="np-core-carousel__dots flex justify-center gap-2 pt-2">
              {Array.from({ length: last + 1 }, (_, position) => (
                <button
                  key={position}
                  type="button"
                  className={`np-core-carousel__dot ${DOT} ${
                    position === activeDot
                      ? "np-core-carousel__dot--active border-primary bg-primary"
                      : "border-secondary bg-transparent"
                  }`}
                  aria-label={`Go to slide ${position + 1}`}
                  aria-current={position === activeDot ? "true" : undefined}
                  onClick={() => stopAnd(position)}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
