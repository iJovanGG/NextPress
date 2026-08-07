import type { UploadResult } from "./types";

// Delivers a verdict to the app. Split from the optimisation worker so that
// retrying a failed post does not re-run an expensive transform.

// Not Cloudflare.NotifyEnv: `wrangler types` would infer the placeholder's
// literal type, and these arrive as secrets at runtime.
interface Env {
  NOTIFY_ENDPOINT: string;
  NOTIFY_SECRET: string;
}

const SECRET_HEADER = "x-nextpress-upload-secret";

// For unavailability too brief to be worth a queue redelivery. Anything
// longer-lived is left to the queue's own backoff.
const ATTEMPTS = 3;
const BACKOFF_MS = [250, 1000];

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function deliver(env: Env, result: UploadResult): Promise<Response> {
  return fetch(env.NOTIFY_ENDPOINT, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [SECRET_HEADER]: env.NOTIFY_SECRET,
    },
    body: JSON.stringify(result),
  });
}

export default {
  async queue(batch: MessageBatch<UploadResult>, env: Env): Promise<void> {
    for (const message of batch.messages) {
      let lastReason = "not attempted";

      for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
        try {
          const response = await deliver(env, message.body);

          if (response.ok) {
            message.ack();
            lastReason = "";
            break;
          }

          // Understood and refused, so retrying cannot change the verdict.
          // Dropped rather than redelivered; the sweep fails the record.
          if (response.status === 422 || response.status === 404) {
            console.error(
              `[nextpress] ${message.body.uploadId} refused with ${response.status} -- dropped`
            );
            message.ack();
            lastReason = "";
            break;
          }

          lastReason = `status ${response.status}`;
        } catch (cause) {
          lastReason = String(cause);
        }

        const backoff = BACKOFF_MS[attempt];
        if (backoff !== undefined) await wait(backoff);
      }

      // Back to the queue, which redelivers and then dead-letters it.
      if (lastReason) {
        console.error(
          `[nextpress] ${message.body.uploadId} not delivered -- ${lastReason}`
        );
        message.retry();
      }
    }
  },
};
