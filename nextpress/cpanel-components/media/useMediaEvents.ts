"use client";

import { useEffect, useRef } from "react";
import type { MediaListItem } from "NextPress/db/queries/media";
import { UPLOAD_EXPIRY_SECONDS } from "NextPress/media/uploadFlags";
import type { PendingTile } from "./types";

const ENDPOINT = "/api/media/events";

// Past the presigned URL's life the verdict is knowable, so a tile still
// waiting here is one no verdict is coming for on this connection.
const TIMEOUT_MS = UPLOAD_EXPIRY_SECONDS * 1000;

interface ReadyEvent {
  uploadId: string;
  item: MediaListItem;
}

interface FailedEvent {
  uploadId: string;
  reason: string;
}

// One stream, opened when something is actually waiting on it and closed when
// nothing is. A view that never uploads holds no connection, and a queue of
// forty files still uses one rather than forty.
export function useMediaEvents({
  tiles,
  onReady,
  onFailed,
  onTimeout,
}: {
  tiles: PendingTile[];
  onReady: (uploadId: string, item: MediaListItem) => void;
  onFailed: (uploadId: string, reason: string) => void;
  onTimeout: (tempId: string) => void;
}) {
  const source = useRef<EventSource>(null);

  // Held in refs so the effect below depends on the waiting ids alone: the
  // callbacks change identity every render and would reopen the stream.
  const handlers = useRef({ onReady, onFailed, onTimeout });

  useEffect(() => {
    handlers.current = { onReady, onFailed, onTimeout };
  });

  // Only a tile whose upload reached the server can be waited on -- before that
  // there is no record for the stream to name.
  const waiting = tiles.filter(
    (tile) => tile.uploadId !== undefined && tile.phase === "verifying"
  );

  // A primitive, so the effect reruns when the set changes rather than when the
  // array is rebuilt. The effect decides whether that change warrants a new
  // connection.
  const key = waiting
    .map((tile) => tile.uploadId)
    .sort()
    .join(",");

  // What the open stream was asked to watch, so an id settling does not reopen
  // it -- the stream simply stops having anything to say about that one.
  const served = useRef(new Set<string>());

  useEffect(() => {
    const pending = key === "" ? [] : key.split(",");

    if (pending.length === 0) {
      source.current?.close();
      source.current = null;
      served.current = new Set();
      return;
    }

    // Every id already covered: whatever changed was something settling, and
    // the connection serving them is still the right one.
    if (pending.every((uploadId) => served.current.has(uploadId))) return;

    source.current?.close();

    const ids = [...new Set([...served.current, ...pending])].sort();
    served.current = new Set(ids);

    const stream = new EventSource(`${ENDPOINT}?ids=${ids.join(",")}`);
    source.current = stream;

    stream.addEventListener("ready", (event) => {
      try {
        const data = JSON.parse((event as MessageEvent<string>).data) as ReadyEvent;
        handlers.current.onReady(data.uploadId, data.item);
      } catch {
        // A frame this client cannot read is not worth tearing the stream down
        // for: the remaining tiles still have their timeouts.
      }
    });

    stream.addEventListener("failed", (event) => {
      try {
        const data = JSON.parse((event as MessageEvent<string>).data) as FailedEvent;
        handlers.current.onFailed(data.uploadId, data.reason);
      } catch {
        // As above.
      }
    });

    // No cleanup closing the stream here: React runs it on every dep change,
    // including the settling case that returns above, which would disconnect
    // exactly when the connection is still wanted. Unmount is handled below.
  }, [key]);

  useEffect(() => {
    return () => {
      source.current?.close();
      source.current = null;
      served.current = new Set();
    };
  }, []);

  // Per tile rather than per stream: each upload started at its own moment, and
  // a batch's last file must not inherit the first one's deadline.
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const live = new Set(waiting.map((tile) => tile.tempId));

    for (const tile of waiting) {
      if (timers.current.has(tile.tempId)) continue;

      timers.current.set(
        tile.tempId,
        setTimeout(() => {
          timers.current.delete(tile.tempId);
          handlers.current.onTimeout(tile.tempId);
        }, TIMEOUT_MS)
      );
    }

    for (const [tempId, timer] of timers.current) {
      if (live.has(tempId)) continue;
      clearTimeout(timer);
      timers.current.delete(tempId);
    }
  }, [waiting]);

  useEffect(() => {
    const timers_ = timers.current;
    return () => {
      for (const timer of timers_.values()) clearTimeout(timer);
      timers_.clear();
    };
  }, []);
}
