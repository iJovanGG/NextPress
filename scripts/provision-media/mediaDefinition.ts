// What the media pipeline needs on the Cloudflare account.

export const MEDIA_QUEUES = {
  uploads: "nextpress-uploads",
  results: "nextpress-results",
  // Where a message goes after its retries run out. Nothing reads it: the
  // upload sweep fails the upload instead.
  dead: "nextpress-dead",
} as const;

// No later than the bundled workerd supports: a date ahead of it stops the
// runtime from starting at all.
export const WORKER_COMPATIBILITY_DATE = "2026-09-01";

export interface WorkerBinding {
  type: string;
  name: string;
  [setting: string]: string;
}

export interface MediaWorker {
  script: string;
  // The bundle that the build step writes, and the module name in the upload.
  file: string;
  compatibilityFlags: string[];
  queue: string;
  consumer: {
    maxBatchSize: number;
    maxBatchTimeoutMs: number;
    maxRetries: number;
  };
}

export const OPTIMISE_WORKER: MediaWorker = {
  script: "nextpress-media-optimise",
  file: "optimise.js",
  compatibilityFlags: ["nodejs_compat"],
  queue: MEDIA_QUEUES.uploads,
  consumer: {
    maxBatchSize: 10,
    // A single upload is one message and never fills a batch, so the
    // default 5s window is spent waiting for nothing while someone watches
    // the uploader.
    maxBatchTimeoutMs: 0,
    maxRetries: 3,
  },
};

// Its own worker rather than a mode of the optimiser: the two share only the
// queue between them, and this one must hold no bucket handle at all. It posts
// a result and nothing else.
export const NOTIFY_WORKER: MediaWorker = {
  script: "nextpress-media-notify",
  file: "notify.js",
  compatibilityFlags: [],
  queue: MEDIA_QUEUES.results,
  consumer: {
    maxBatchSize: 10,
    // The browser is blocked on this hop, so the batch window is the last
    // thing between a verified upload and the record appearing.
    maxBatchTimeoutMs: 0,
    // More than the optimiser's: a result is cheap to redeliver, and the
    // app being briefly unreachable is the common failure.
    maxRetries: 5,
  },
};

export function optimiseBindings(bucket: string, privateBucket: string): WorkerBinding[] {
  return [
    { type: "r2_bucket", name: "MEDIA_BUCKET", bucket_name: bucket },
    { type: "r2_bucket", name: "PRIVATE_BUCKET", bucket_name: privateBucket },
    // An R2 event names its bucket, and a binding does not, so the worker matches by name.
    { type: "plain_text", name: "PRIVATE_BUCKET_NAME", text: privateBucket },
    // R2 image transforms are opt-in per account. Without this binding the
    // worker still validates and reports; it just reports no variants.
    { type: "images", name: "IMAGES" },
    { type: "queue", name: "RESULTS", queue_name: MEDIA_QUEUES.results },
  ];
}

// Secrets, not plain values: the endpoint of the app is not public knowledge
// either, and the worker reads both as one kind of binding.
export const NOTIFY_SECRET_NAME = "NOTIFY_SECRET";
export const NOTIFY_ENDPOINT_NAME = "NOTIFY_ENDPOINT";

// The R2 events that start the pipeline, on the bucket for the uploads queue.
// A multipart upload and a copy end in an object too, and neither is a
// PutObject.
export const BUCKET_EVENT_ACTIONS = [
  "PutObject",
  "CopyObject",
  "CompleteMultipartUpload",
];
