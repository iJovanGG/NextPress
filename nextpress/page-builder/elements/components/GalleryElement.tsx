"use client";

import { useState } from "react";
import type { DocumentContext } from "NextPress/page-builder/registry/types";
import { oneOf } from "../basic";
import { GALLERY_LAYOUTS, imageFile, imageSizes, numberIn, pickedImages } from "../media";
import EmptyMedia from "./EmptyMedia";
import Lightbox from "./Lightbox";

// The columns and the gap are in the element stylesheet.
const GRID_ITEMS = "grid";
const MASONRY_ITEMS = "block";
const GRID_ITEM = "block";
const MASONRY_ITEM = "block break-inside-avoid";

export default function GalleryElement({
  settings = {},
  documentContext,
}: {
  settings?: Record<string, unknown>;
  documentContext?: DocumentContext;
  [prop: string]: unknown;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const images = pickedImages(settings.images).map(imageFile);
  const sizes = imageSizes(Math.round(numberIn(settings.columns, 1, 12, 3)));

  if (images.length === 0) {
    if (documentContext !== "builder") return null;
    return <EmptyMedia />;
  }

  // A click in the canvas selects the element, so the lightbox is live only.
  const lightbox = settings.lightbox !== false && documentContext !== "builder";
  const layout = oneOf(GALLERY_LAYOUTS, settings.layout, "normal");
  const itemClass = layout === "masonry" ? MASONRY_ITEM : GRID_ITEM;

  return (
    <>
      <div
        className={
          layout === "masonry"
            ? `np-core-gallery__items np-core-gallery--masonry ${MASONRY_ITEMS}`
            : `np-core-gallery__items ${GRID_ITEMS}`
        }
      >
        {images.map((image, position) => {
          const picture = (
            <img
              className="np-core-gallery__image block h-auto w-full"
              src={image.src}
              srcSet={image.srcSet}
              sizes={sizes}
              width={image.width}
              height={image.height}
              loading="lazy"
              alt={image.alt}
            />
          );

          return lightbox ? (
            <a
              key={position}
              className={`np-core-gallery__item ${itemClass}`}
              href={image.fullSrc}
              onClick={(event) => {
                event.preventDefault();
                setOpen(position);
              }}
            >
              {picture}
            </a>
          ) : (
            <div key={position} className={`np-core-gallery__item ${itemClass}`}>
              {picture}
            </div>
          );
        })}
      </div>
      {lightbox && open !== null && (
        <Lightbox
          images={images.map((image) => ({ src: image.fullSrc, alt: image.alt }))}
          index={open}
          onClose={() => setOpen(null)}
          onChange={setOpen}
        />
      )}
    </>
  );
}
