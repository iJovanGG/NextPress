import { LRUCache } from "lru-cache";
import { UPLOAD_EXPIRY_SECONDS } from "NextPress/media/uploadFlags";
import { nextpressCaches } from "NextPress/caches/nextpressCaches";

// Where the browser waits for a verdict it does not produce. Its PUT is done,
// but the record moves on the result endpoint's request, which the workers reach
// on their own schedule.
//
// An entry is a promise, not an event, so the two orderings collapse into one:
// whoever arrives first creates it. A result that beats the waiter resolves an
// entry nobody is awaiting yet, and the waiter that shows up later reads the
// settled value instead of blocking on a signal that already passed.
//
// Settling is always post-commit: resolving before the UPDATE returns would
// wake a waiter that then reads the record as still pending.
//
// In-process, so a waiter only hears a result its own instance received. Across
// instances the wait expires as `pending`, which is what the caller shows while
// a record is still settling anyway.

const MAX_ENTRIES = 1000;

// The entry outlives any waiter that could still want it: past the presigned
// URL's life the verdict is knowable and nobody is waiting on this any more.
const TTL_MS = UPLOAD_EXPIRY_SECONDS * 1000;

export type ConfirmationOutcome =
  | { status: "ready" }
  | { status: "failed"; reason: string }
  // Nothing was decided in time. Not a refusal: the sweep still owns the record,
  // so a caller must report this as work in progress rather than as an error.
  | { status: "pending" };

export interface PendingConfirmation {
  promise: Promise<ConfirmationOutcome>;
  settle: (outcome: ConfirmationOutcome) => void;
}

const store = (nextpressCaches.uploadConfirmations ??= new LRUCache<string, PendingConfirmation>({
  max: MAX_ENTRIES,
  ttl: TTL_MS,
  // Without this a settled entry nobody collected is held until something
  // evicts it, and an upload whose waiter already gave up is exactly that.
  ttlAutopurge: true,
}));

function createPendingConfirmation(): PendingConfirmation {
  let settle!: (outcome: ConfirmationOutcome) => void;
  const promise = new Promise<ConfirmationOutcome>((resolve) => {
    settle = resolve;
  });

  return { promise, settle };
}

function entryFor(uploadId: string): PendingConfirmation {
  const existing = store.get(uploadId);
  if (existing) return existing;

  const created = createPendingConfirmation();
  store.set(uploadId, created);

  return created;
}

// Called from the result endpoint once the UPDATE has returned. Creates the
// entry when none exists so a verdict that beats its waiter is kept rather
// than dropped.
export function settleUploadConfirmation(
  uploadId: string,
  outcome: ConfirmationOutcome
): void {
  entryFor(uploadId).settle(outcome);
}

// Resolves to `pending` rather than rejecting on timeout: the upload is still
// live at that point and the sweep will finish it.
export async function waitForUploadConfirmation(
  uploadId: string
): Promise<ConfirmationOutcome> {
  const entry = entryFor(uploadId);

  let timer: NodeJS.Timeout | undefined;
  const expiry = new Promise<ConfirmationOutcome>((resolve) => {
    timer = setTimeout(() => resolve({ status: "pending" }), TTL_MS);
  });

  try {
    return await Promise.race([entry.promise, expiry]);
  } finally {
    // The timer holds the event loop open for the full wait otherwise, which
    // would keep a finished request's process work alive.
    clearTimeout(timer);
  }
}

export function clearUploadConfirmations(): void {
  store.clear();
}
