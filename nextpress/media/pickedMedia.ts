// What a file picker stores: keys only, so moving the bucket needs no data
// change. The browser and the server share it, so it imports nothing.

export interface PickedMediaSize {
  key: string;
  // A file that is not an image can have no dimensions.
  width?: number;
  height?: number;
}

export interface PickedMedia {
  mediaId: number;
  filename: string;
  mimeType: string;
  size: number;
  // The media record's alt text when the file was picked.
  alt: string | null;
  // `full` is the uploaded file; every other label is one of its variants.
  sizes: { full: PickedMediaSize } & Partial<Record<string, PickedMediaSize>>;
}

// What a live element gets: the page renderer removes the id, so the public
// HTML cannot list the media table. An element types its setting with this, so
// it works the same in the builder, where the id is still present.
export type PublicPickedMedia = Omit<PickedMedia, "mediaId">;
