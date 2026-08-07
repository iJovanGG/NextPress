"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { uploadFile, type UploadTicketResponse } from "./upload";
import type { PendingPhase, PendingTile } from "./types";

export type RequestUpload = (input: {
  filename: string;
  contentType: string;
  size: number;
}) => Promise<UploadTicketResponse>;

// One at a time, but the queue never closes: adding files while an upload runs
// appends to it rather than being refused. Sequential because decoding several
// large images at once is what exhausts the tab's memory.
export function useMediaUploadQueue(requestUpload: RequestUpload) {
  const [tiles, setTiles] = useState<PendingTile[]>([]);

  // The queue and the running flag are refs: the drain loop reads them across
  // awaits, where a state snapshot would be stale.
  const queue = useRef<{ tempId: string; file: File }[]>([]);
  const running = useRef(false);
  const cancelled = useRef(new Set<string>());

  const patch = useCallback(
    (tempId: string, changes: Partial<PendingTile>) => {
      setTiles((current) =>
        current.map((tile) =>
          tile.tempId === tempId ? { ...tile, ...changes } : tile
        )
      );
    },
    []
  );

  const drain = useCallback(async () => {
    if (running.current) return;
    running.current = true;

    try {
      for (;;) {
        const next = queue.current.shift();
        if (!next) break;

        // Cancelled while it waited its turn; the tile is already gone.
        if (cancelled.current.delete(next.tempId)) continue;

        try {
          await uploadFile(next.file, requestUpload, (phase, uploadId) =>
            patch(next.tempId, uploadId === undefined ? { phase } : { phase, uploadId })
          );
        } catch (cause) {
          patch(next.tempId, {
            phase: "failed",
            error: cause instanceof Error ? cause.message : String(cause),
          });
        }
      }
    } finally {
      running.current = false;
    }
  }, [patch, requestUpload]);

  const enqueue = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;

      const added = files.map((file) => ({
        tempId: crypto.randomUUID(),
        file,
      }));

      setTiles((current) => [
        // Newest first, matching the grid's default ordering.
        ...added.map(({ tempId, file }) => ({
          tempId,
          filename: file.name,
          phase: "queued" as PendingPhase,
        })),
        ...current,
      ]);

      queue.current.push(...added);
      void drain();
    },
    [drain]
  );

  // Only while the file is still waiting its turn: once uploadFile has run,
  // the record exists and the objects may already be in the bucket, so dropping
  // the tile would leave an upload nobody is watching. The queue is the
  // authority -- an item leaves it exactly when its upload starts.
  const cancel = useCallback((tempId: string) => {
    const waiting = queue.current.some((item) => item.tempId === tempId);
    if (!waiting) return;

    cancelled.current.add(tempId);
    queue.current = queue.current.filter((item) => item.tempId !== tempId);
    setTiles((current) => current.filter((tile) => tile.tempId !== tempId));
  }, []);

  const dismiss = useCallback((tempId: string) => {
    setTiles((current) => current.filter((tile) => tile.tempId !== tempId));
  }, []);

  // Called when the stream reports a verdict, so the tile stops being one.
  const settle = useCallback((uploadId: string) => {
    setTiles((current) => current.filter((tile) => tile.uploadId !== uploadId));
  }, []);

  const fail = useCallback(
    (uploadId: string, error: string) => {
      setTiles((current) =>
        current.map((tile) =>
          tile.uploadId === uploadId ? { ...tile, phase: "failed", error } : tile
        )
      );
    },
    []
  );

  // A tile whose upload finished but whose verdict never arrived. Not reported
  // as a failure: the record may still settle and the sweep still owns it.
  const timeout = useCallback((tempId: string) => {
    setTiles((current) =>
      current.map((tile) =>
        tile.tempId === tempId
          ? {
              ...tile,
              phase: "failed",
              error: "Still processing. Reload to check.",
            }
          : tile
      )
    );
  }, []);

  useEffect(() => {
    return () => {
      queue.current = [];
    };
  }, []);

  return { tiles, enqueue, cancel, dismiss, settle, fail, timeout };
}
