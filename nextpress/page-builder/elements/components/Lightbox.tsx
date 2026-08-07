"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { OVERLAY_BUTTON } from "./overlayButton";

const CORNER = "absolute px-3.5 py-2 text-[1.75rem]";

export interface LightboxImage {
  src: string;
  alt: string;
}

export default function Lightbox({
  images,
  index,
  onClose,
  onChange,
}: {
  images: LightboxImage[];
  index: number;
  onClose: () => void;
  onChange: (index: number) => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const several = images.length > 1;
  const image = images[index];

  // Focus goes in on open and back to the trigger on close; the page cannot scroll behind it.
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    close.current?.focus();

    return () => {
      document.body.style.overflow = overflow;
      trigger?.focus();
    };
  }, []);

  useEffect(() => {
    const move = (step: number) => onChange((index + step + images.length) % images.length);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      else if (event.key === "ArrowLeft" && several) move(-1);
      else if (event.key === "ArrowRight" && several) move(1);
      else if (event.key === "Tab") {
        const buttons = [...(dialog.current?.querySelectorAll("button") ?? [])];
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [index, images.length, several, onChange, onClose]);

  if (!image) return null;

  return createPortal(
    <div ref={dialog} className="np-core-lightbox fixed inset-0 z-[1000] flex items-center justify-center bg-[rgb(0_0_0/0.9)]" role="dialog" aria-modal="true" aria-label="Image viewer">
      <img className="np-core-lightbox__image max-h-[90vh] max-w-[90vw] object-contain" src={image.src} alt={image.alt} />
      <button ref={close} type="button" className={`np-core-lightbox__close ${OVERLAY_BUTTON} ${CORNER} top-4 right-4`} aria-label="Close" onClick={onClose}>
        ×
      </button>
      {several && (
        <>
          <button
            type="button"
            className={`np-core-lightbox__prev ${OVERLAY_BUTTON} ${CORNER} top-1/2 left-4 -translate-y-1/2`}
            aria-label="Previous image"
            onClick={() => onChange((index - 1 + images.length) % images.length)}
          >
            ‹
          </button>
          <button
            type="button"
            className={`np-core-lightbox__next ${OVERLAY_BUTTON} ${CORNER} top-1/2 right-4 -translate-y-1/2`}
            aria-label="Next image"
            onClick={() => onChange((index + 1) % images.length)}
          >
            ›
          </button>
        </>
      )}
    </div>,
    document.body
  );
}
