"use client";

import { emptiedValue, jsonFieldValue } from "../emptyOf";
import FileIcon from "NextPress/components/FileIcon";
import { NextpressMedia } from "NextPress/media/NextpressMedia";
import type { PickedMedia } from "NextPress/media/pickedMedia";
import MediaPickerHost, { pickFile } from "./MediaPickerHost";
import { controlHook, type FilePickerControlConfig } from "../types";

// The thumb, else the full file for an image. Nothing for a file that is not an
// image: a PDF in an <img> is a broken image.
function previewUrl(value: PickedMedia): string | undefined {
  const media = new NextpressMedia(value);
  if (value.sizes.thumb) return media.url("thumb");
  return value.mimeType.startsWith("image/") ? media.url("full") : undefined;
}

const NO_TYPES: string[] = [];

export default function FilePickerControl({
  name,
  id,
  value,
  default: fallback,
  disabled,
  styleType,
  mediaTypes = NO_TYPES,
  onChange,
}: FilePickerControlConfig) {
  const current = value ?? fallback;
  const show = () => pickFile({ mediaTypes, onPick: onChange });

  const preview = current && previewUrl(current);

  return (
    <div className={`${controlHook(styleType, "filepicker")} flex items-center gap-2`}>
      <input type="hidden" name={name} value={jsonFieldValue({ type: "filepicker" }, value)} />

      <button
        type="button"
        id={id}
        disabled={disabled}
        onClick={show}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-dashed border-gray-300 bg-white p-1.5 text-left text-xs text-gray-700 hover:border-primary/50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
      >
        {current ? (
          <>
            <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded bg-gray-100 dark:bg-gray-800">
              {preview ? (
                // Plain <img>: R2 serves through Cloudflare's CDN already.
                <img src={preview} alt="" className="size-full object-cover" />
              ) : (
                <span data-testid="filepicker-file-icon" className="flex size-8 text-gray-400">
                  <FileIcon filename={current.filename} className="size-8" />
                </span>
              )}
            </span>
            <span className="truncate">{current.filename}</span>
          </>
        ) : (
          <span className="px-1 py-2.5">Choose file</span>
        )}
      </button>

      {current && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(emptiedValue({ type: "filepicker" }, fallback))}
          className="shrink-0 rounded px-2 py-1 text-xs text-gray-500 hover:bg-gray-100 hover:text-error-500 disabled:opacity-50 dark:text-gray-400 dark:hover:bg-white/5"
        >
          Remove
        </button>
      )}

      <MediaPickerHost />
    </div>
  );
}
