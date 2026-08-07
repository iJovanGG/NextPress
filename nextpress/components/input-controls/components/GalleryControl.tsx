"use client";

import FileIcon from "NextPress/components/FileIcon";
import { NextpressMedia } from "NextPress/media/NextpressMedia";
import type { PickedMedia } from "NextPress/media/pickedMedia";
import MediaPickerHost, { pickGallery } from "./MediaPickerHost";
import { controlHook, type GalleryControlConfig } from "../types";
import { emptiedValue, jsonFieldValue } from "../emptyOf";

// The thumb, else the full file for an image. Nothing for a file that is not
// an image: a PDF in an <img> is a broken image.
function previewUrl(value: PickedMedia): string | undefined {
  const media = new NextpressMedia(value);
  if (value.sizes.thumb) return media.url("thumb");
  return value.mimeType.startsWith("image/") ? media.url("full") : undefined;
}

const NO_TYPES: string[] = [];
const NO_ITEMS: PickedMedia[] = [];

export default function GalleryControl({
  name,
  id,
  value,
  default: fallback,
  disabled,
  styleType,
  mediaTypes = NO_TYPES,
  minItems,
  maxItems,
  onChange,
}: GalleryControlConfig) {
  const current = value ?? fallback ?? NO_ITEMS;
  const show = () =>
    pickGallery({ mediaTypes, minItems, maxItems, value: current, onApply: (chosen) => onChange(chosen ?? emptiedValue({ type: "gallery" }, fallback)) });

  return (
    <div className={controlHook(styleType, "gallery")}>
      <input type="hidden" name={name} value={jsonFieldValue({ type: "gallery" }, value)} />

      {current.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {current.map((item) => {
            const preview = previewUrl(item);
            return (
              <button
                key={item.mediaId}
                type="button"
                disabled={disabled}
                onClick={show}
                title={item.filename}
                className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-gray-800"
              >
                {preview ? (
                  // Plain <img>: R2 serves through Cloudflare's CDN already.
                  <img src={preview} alt="" className="size-full object-cover" />
                ) : (
                  <span data-testid="gallery-file-icon" className="flex size-10 text-gray-400">
                    <FileIcon filename={item.filename} className="size-10" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      <button
        type="button"
        id={id}
        disabled={disabled}
        onClick={show}
        className="rounded-lg border border-dashed border-gray-300 bg-white px-3 py-2 text-xs text-gray-700 hover:border-primary/50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
      >
        {current.length > 0 ? "Edit gallery" : "Add images"}
      </button>

      <MediaPickerHost />
    </div>
  );
}
