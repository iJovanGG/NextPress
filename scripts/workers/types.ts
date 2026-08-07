// What the two workers pass between them, and what the notify worker posts to
// the app. The app validates every field of this again on arrival -- see
// nextpress/media/uploadResult.ts -- because a queue message is not a caller
// the app can identify.

export interface ResultVariant {
  label: string;
  key: string;
  mimeType: string;
  size: number;
  width?: number;
  height?: number;
}

export type UploadResult =
  | {
      uploadId: string;
      status: "ready";
      key: string;
      mimeType: string;
      size: number;
      width?: number;
      height?: number;
      variants: ResultVariant[];
    }
  | { uploadId: string; status: "failed"; reason: string };

// An R2 event notification. The object names its own upload through the folder it sits in.
export interface R2Event {
  // The name of the bucket that sent the event.
  bucket?: string;
  object: { key: string; size?: number };
}
