"use client";

import { useEffect, useState } from "react";
import type { MediaDetail } from "NextPress/db/queries/media";
import { VARIANT_BOUNDS } from "NextPress/media/uploadFlags";
import { isResizableImage } from "NextPress/media/uploadPolicy";
import { formatBytes, formatDateTimeLong } from "NextPress/helpers/format";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <span className="shrink-0 text-[13px] font-medium text-gray-500 dark:text-gray-400">
        {label}
      </span>
      <span className="text-right text-sm break-all text-gray-900 dark:text-gray-100">
        {children}
      </span>
    </div>
  );
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  // A stale timer firing after unmount would set state on a dead component.
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(value);
        setCopied(true);
      }}
      className="shrink-0 cursor-pointer text-[13px] text-brand-500 hover:underline dark:text-brand-400"
    >
      {copied ? "Copied" : label}
    </button>
  );
}

// The canonical variant is passed in alongside the derivatives so the list
// reads as every rendition, though the record stores it in a column, not jsonb.
function VariantLine({
  label,
  bound,
  width,
  height,
  size,
  url,
  canonical,
}: {
  label: string;
  bound?: number;
  width?: number | null;
  height?: number | null;
  size: number;
  url: string;
  canonical?: boolean;
}) {
  return (
    <li className="flex items-center justify-between gap-3 border-b border-gray-100 py-3 last:border-0 dark:border-gray-800/60">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-gray-100">
          {label}
          {canonical && (
            <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-normal text-gray-500 dark:bg-gray-800 dark:text-gray-400">
              original
            </span>
          )}
        </span>
        <span className="text-[13px] text-gray-500 dark:text-gray-400">
          {width && height ? `${width} x ${height}` : "no dimensions"}
          {" · "}
          {formatBytes(size)}
          {bound !== undefined && ` · max ${bound}px`}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="text-[13px] text-brand-500 hover:underline dark:text-brand-400"
        >
          View
        </a>
        <CopyButton value={url} label="Copy" />
      </div>
    </li>
  );
}

// Everything known about one file, without deciding where it is shown: the
// media page puts this in a modal, a picker puts it in a side panel.
export default function MediaDetailFields({
  detail,
  footer,
}: {
  detail: MediaDetail;
  // Whatever the host offers to do with the file -- deleting on the media
  // page, inserting in a picker. Kept out of here so neither surface inherits
  // the other's actions.
  footer?: React.ReactNode;
}) {
  return (
    <>
      <div className="flex flex-col divide-y divide-gray-100 p-5 dark:divide-gray-800/60">
        <Field label="Uploaded">{formatDateTimeLong(detail.createdAt)}</Field>
        <Field label="Type">{detail.mimeType}</Field>
        <Field label="Size">{formatBytes(detail.size)}</Field>
        {detail.width && detail.height && (
          <Field label="Dimensions">
            {detail.width} x {detail.height}
          </Field>
        )}
        <Field label="Status">{detail.status}</Field>
        {detail.alt && <Field label="Alt text">{detail.alt}</Field>}
      </div>

      <div className="border-t border-gray-200 p-5 dark:border-gray-800">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label
            htmlFor="media-detail-url"
            className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400"
          >
            File URL
          </label>
          <div className="flex items-center gap-3">
            {detail.mimeType.startsWith("application/") && (
              <a
                href={detail.url}
                target="_blank"
                rel="noreferrer"
                className="text-[13px] text-brand-500 hover:underline dark:text-brand-400"
              >
                View
              </a>
            )}
            <CopyButton value={detail.url} label="Copy URL" />
          </div>
        </div>
        <input
          id="media-detail-url"
          type="text"
          readOnly
          value={detail.url}
          onFocus={(event) => event.target.select()}
          className="w-full rounded border border-gray-300 px-2.5 py-1.5 text-[13px] text-gray-600 outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
        />
      </div>

      {isResizableImage(detail.mimeType) && (
        <div className="border-t border-gray-200 p-5 dark:border-gray-800">
          <span className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Sizes
          </span>

          <ul className="mt-2 flex flex-col">
            <VariantLine
              label="full"
              bound={VARIANT_BOUNDS.full}
              width={detail.width}
              height={detail.height}
              size={detail.size}
              url={detail.url}
              canonical
            />
            {detail.variants.map((variant) => (
              <VariantLine
                key={variant.label}
                label={variant.label}
                bound={VARIANT_BOUNDS[variant.label as keyof typeof VARIANT_BOUNDS]}
                width={variant.width}
                height={variant.height}
                size={variant.size}
                url={variant.url}
              />
            ))}
          </ul>

          {detail.variants.length === 0 && (
            <p className="mt-2 text-[13px] text-gray-500 dark:text-gray-400">
              No derivatives -- the source was already within every bound.
            </p>
          )}
        </div>
      )}

      {footer && (
        <div className="mt-auto border-t border-gray-200 p-5 dark:border-gray-800">
          {footer}
        </div>
      )}
    </>
  );
}
