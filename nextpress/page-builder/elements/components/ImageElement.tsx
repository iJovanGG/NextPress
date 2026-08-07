import { NextpressMedia } from "NextPress/media/NextpressMedia";
import type { PublicPickedMedia } from "NextPress/media/pickedMedia";
import type { DocumentContext } from "NextPress/page-builder/registry/types";

// No hooks and no builder twin: the canvas and the live page render this same
// component, and documentContext decides what an empty element shows.
export default function ImageElement({
  settings = {},
  documentContext,
}: {
  settings?: Record<string, unknown>;
  documentContext?: DocumentContext;
  [prop: string]: unknown;
}) {
  const image = settings.image as PublicPickedMedia | undefined;

  if (!image) {
    if (documentContext !== "builder") return null;
    return (
      <div className="flex min-h-24 items-center justify-center rounded border border-dashed border-gray-300 bg-gray-50 text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400">
        Pick an image
      </div>
    );
  }

  const media = new NextpressMedia(image);
  const { width, height } = image.sizes.full;
  const alt = typeof settings.alt === "string" && settings.alt !== "" ? settings.alt : image.alt;

  return (
    // Plain <img>: R2 serves through Cloudflare's CDN already, so next/image
    // would add an optimisation hop through this server.
    <img
      src={media.url("full")}
      srcSet={media.srcset() || undefined}
      sizes="100vw"
      width={width}
      height={height}
      loading="lazy"
      alt={alt ?? ""}
      className="block h-auto max-w-full"
    />
  );
}
