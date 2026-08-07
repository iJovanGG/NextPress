// What a library instance is for. The media page and a picker modal differ
// only in this, which is what keeps them one component.
export interface MediaLibraryConfig {
  multipleSelect: boolean;

  // Exact types rather than a pattern: the supported set is small and closed.
  // Empty means every type.
  mediaTypes: string[];

  // Window-level drops upload from anywhere on the page. A library inside a
  // modal must not do that -- it would swallow drops meant for whatever is
  // behind it.
  dropTarget: "window" | "container" | "none";

  // Off inside a modal: a picker has no business writing the host page's URL.
  syncUrl: boolean;

  // A picker sets it, so a file cannot be deleted while one is being chosen.
  hideDelete?: boolean;
}

// An upload before it is a record. `tempId` exists because the tile is rendered
// before requestUpload has returned an id, and React needs a stable key from
// the first frame.
export interface PendingTile {
  tempId: string;
  uploadId?: string;
  filename: string;
  phase: PendingPhase;
  error?: string;
}

export type PendingPhase =
  | "queued"
  | "preparing"
  | "uploading"
  | "verifying"
  | "failed";

export const PHASE_LABELS: Record<PendingPhase, string> = {
  queued: "Queued",
  preparing: "Preparing",
  uploading: "Uploading",
  verifying: "Verifying",
  failed: "Failed",
};

