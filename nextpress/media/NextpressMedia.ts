import type { PublicPickedMedia } from "./pickedMedia";

// Next inlines the public value into host code. An addon bundle is not built
// by Next, so it reads the server env, or in the browser a global the host sets.
function publicBaseUrl(): string {
  let value: string | undefined;
  try {
    value =
      process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL || process.env.R2_PUBLIC_BASE_URL;
  } catch {
    value = undefined;
  }
  value ||= globalThis.__NEXTPRESS_MEDIA_BASE_URL__;

  return (value ?? "").replace(/\/+$/, "");
}

// Builds the URLs of a file picker value. Works in the browser and on the
// server, with or without the media id.
export class NextpressMedia {
  constructor(private readonly media: PublicPickedMedia) {}

  // A size the file does not have gives the full file.
  url(size = "full"): string {
    const chosen = this.media.sizes[size] ?? this.media.sizes.full;
    return `${publicBaseUrl()}/${chosen.key}`;
  }

  // Only a size with a width can be a candidate, so a file with no dimensions
  // gives an empty string.
  srcset(): string {
    return Object.keys(this.media.sizes)
      .flatMap((label) => {
        const width = this.media.sizes[label]?.width;
        return width === undefined ? [] : [`${this.url(label)} ${width}w`];
      })
      .join(", ");
  }
}
